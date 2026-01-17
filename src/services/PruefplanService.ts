// ============================================
// Prüfplan Service - API-Integration
// ============================================

import type {
  Pruefplan,
  Pruefschritt,
  PruefschrittStatus,
} from '../types/menu.types';
import {
  fetchPruefplaene,
  type ApiPruefplan,
} from './api';
import { findEndpointForPlan } from '../config/pruefplanEndpoints';

// API-Format → Internes Format transformieren
// Backend liefert: { id, name, desc }
// Frontend braucht: { id, name, schritte: [{ bezeichnung, endpointUrl, ... }] }
const transformApiToInternal = (apiPlan: ApiPruefplan): Pruefplan | null => {
  // Validierung
  if (!apiPlan || !apiPlan.name || !apiPlan.desc) {
    console.warn('[PruefplanService] Ungültiger Plan:', apiPlan);
    return null;
  }

  // Endpoint automatisch aus Namen finden
  const endpoint = findEndpointForPlan(apiPlan.name);
  
  // Plan IMMER erstellen, auch ohne Endpoint (für UI disabled state)
  return {
    id: apiPlan.id,
    name: apiPlan.name,
    schritte: [{
      id: 0,
      nummer: 1,
      bezeichnung: apiPlan.desc,
      endpointUrl: endpoint || '', // Leer wenn kein Endpoint gefunden
      condition: null,
      status: 'wartend',
    }],
  };
};

class PruefplanService {
  private pruefplaene: Pruefplan[] = [];
  private loaded: boolean = false;
  private loading: Promise<void> | null = null;

  // Prüfpläne von API laden
  async loadPruefplaene(): Promise<void> {
    if (this.loaded) return;
    if (this.loading) return this.loading;

    this.loading = (async () => {
      try {
        const response = await fetchPruefplaene();
        
        console.log('[PruefplanService] API Response:', response);
        
        if (response.ok && response.data?.plans) {
          // Alle Pläne transformieren und laden (auch ohne Endpoint)
          this.pruefplaene = response.data.plans
            .map(transformApiToInternal)
            .filter((plan): plan is Pruefplan => plan !== null);
          
          this.loaded = true;
          
          // Debug-Info: Welche Pläne haben Endpoints?
          const withEndpoint = this.pruefplaene.filter(p => p.schritte[0]?.endpointUrl).length;
          const withoutEndpoint = this.pruefplaene.length - withEndpoint;
          
          console.log(`[PruefplanService] Prüfpläne geladen: ${this.pruefplaene.length} (${withEndpoint} mit Endpoint, ${withoutEndpoint} ohne)`);
        } else {
          console.error('[PruefplanService] API-Fehler:', response);
        }
      } catch (error) {
        console.error('[PruefplanService] Fehler beim Laden:', error);
      }
    })();

    return this.loading;
  }

  getPruefplaene(): Pruefplan[] {
    return this.pruefplaene;
  }

  getPruefplan(id: number): Pruefplan | undefined {
    return this.pruefplaene.find((p) => p.id === id);
  }

  isLoaded(): boolean {
    return this.loaded;
  }

  updateSchrittStatus(
    pruefplanId: number,
    schrittId: number,
    status: PruefschrittStatus
  ): void {
    const plan = this.pruefplaene.find((p) => p.id === pruefplanId);
    if (plan) {
      const schritt = plan.schritte.find((s) => s.id === schrittId);
      if (schritt) {
        schritt.status = status;
      }
    }
  }

  resetPruefplan(pruefplanId: number): void {
    const plan = this.pruefplaene.find((p) => p.id === pruefplanId);
    if (plan) {
      plan.schritte.forEach((s) => {
        s.status = 'wartend';
      });
    }
  }

  async reload(): Promise<void> {
    this.loaded = false;
    this.loading = null;
    await this.loadPruefplaene();
  }
}

export const pruefplanService = new PruefplanService();
export default PruefplanService;
