// ============================================
// PruefplaenePanel - Haupt-Container mit State-Management
// Verwendet jetzt echte API-Calls nach Main_Doku.json
// ============================================

import React, { useState, useCallback, useRef, useEffect } from 'react';
import type { Pruefplan, PruefplanAnsicht, PruefschrittStatus } from '../../types/menu.types';
import type { StatusTyp } from '../StatusLog';
import { pruefplanService } from '../../services/PruefplanService';
import { executeStep } from '../../services/api';
import PruefplanListe from './PruefplanListe';
import PruefplanAktiv from './PruefplanAktiv';
import ConditionPopup from './ConditionPopup';
import './menu.css';

// ============================================
// Props Interface
// ============================================
interface PruefplaenePanelProps {
  setzeStatus?: (nachricht: string, typ?: StatusTyp) => void;
}

// ============================================
// Condition-Popup State Interface
// ============================================
interface ConditionPopupState {
  sichtbar: boolean;
  nachricht: string;
  wartAufBestaetigung: boolean;
}

const PruefplaenePanel: React.FC<PruefplaenePanelProps> = ({ setzeStatus }) => {
  // ============================================
  // State
  // ============================================
  const [ansicht, setAnsicht] = useState<PruefplanAnsicht>('liste');
  const [ausgewaehlterPlan, setAusgewaehlterPlan] = useState<Pruefplan | null>(null);
  const [aktiverSchrittIndex, setAktiverSchrittIndex] = useState<number>(0);
  const [simulationLaeuft, setSimulationLaeuft] = useState<boolean>(false);
  
  // Condition-Popup State
  const [conditionPopup, setConditionPopup] = useState<ConditionPopupState>({
    sichtbar: false,
    nachricht: '',
    wartAufBestaetigung: false,
  });

  // Abbruch-Flag
  const abbruchRef = useRef<boolean>(false);

  // Prüfpläne State
  const [pruefplaene, setPruefplaene] = useState<Pruefplan[]>([]);
  const [ladeStatus, setLadeStatus] = useState<'laden' | 'fertig' | 'fehler'>('laden');

  // ============================================
  // Status-Hilfsfunktion
  // ============================================
  const updateStatus = useCallback((nachricht: string, typ: StatusTyp = 'info') => {
    if (setzeStatus) {
      setzeStatus(nachricht, typ);
    }
  }, [setzeStatus]);

  // Prüfpläne von API laden
  useEffect(() => {
    const ladePruefplaene = async () => {
      try {
        await pruefplanService.loadPruefplaene();
        setPruefplaene(pruefplanService.getPruefplaene());
        setLadeStatus('fertig');
      } catch (error) {
        console.error('Fehler beim Laden der Prüfpläne:', error);
        setLadeStatus('fehler');
      }
    };
    ladePruefplaene();
  }, []);

  // Initial-Status setzen
  useEffect(() => {
    if (ansicht === 'liste') {
      updateStatus('Prüfplan auswählen', 'info');
    }
  }, [ansicht, updateStatus]);

  // ============================================
  // Schritt-Status Update (immutable)
  // ============================================
  const updateSchrittStatus = useCallback((index: number, neuerStatus: PruefschrittStatus) => {
    setAusgewaehlterPlan((prevPlan) => {
      if (!prevPlan) return null;
      
      const neueSchritte = prevPlan.schritte.map((schritt, i) => {
        if (i === index) {
          return { ...schritt, status: neuerStatus };
        }
        return schritt;
      });

      return {
        ...prevPlan,
        schritte: neueSchritte,
      };
    });
  }, []);

  // ============================================
  // Condition-Popup Funktionen
  // ============================================
  const zeigeCondition = useCallback((nachricht: string, wartAufBestaetigung: boolean = false) => {
    setConditionPopup({ sichtbar: true, nachricht, wartAufBestaetigung });
  }, []);

  const schliesseCondition = useCallback(() => {
    setConditionPopup({ sichtbar: false, nachricht: '', wartAufBestaetigung: false });
  }, []);

  // ============================================
  // Einzelnen Schritt ausführen (echter API-Call - wartet auf Backend)
  // ============================================
  const fuehreSchrittAus = useCallback(async (schrittIndex: number, plan: Pruefplan): Promise<boolean> => {
    const schritt = plan.schritte[schrittIndex];
    
    // Status auf aktiv setzen
    updateSchrittStatus(schrittIndex, 'aktiv');
    updateStatus(`${schritt.bezeichnung} ...`, 'info');
    
    // Hat dieser Schritt eine Condition? → Zuerst anzeigen
    if (schritt.condition) {
      zeigeCondition(schritt.condition, true);
      
      // Warten auf Benutzer-Bestätigung
      return new Promise((resolve) => {
        const checkPopup = setInterval(() => {
          // Prüfen ob Popup geschlossen wurde
          setConditionPopup((current) => {
            if (!current.sichtbar && current.wartAufBestaetigung === false) {
              clearInterval(checkPopup);
              
              // Jetzt API-Call machen - wartet bis zu 15 Minuten
              executeStep(schritt.endpointUrl).then((result) => {
                if (result.ok) {
                  updateSchrittStatus(schrittIndex, 'abgeschlossen');
                  updateStatus(`${schritt.bezeichnung} ✓`, 'erfolg');
                  resolve(true);
                } else {
                  updateSchrittStatus(schrittIndex, 'fehler');
                  updateStatus(`${schritt.bezeichnung} - Fehler ✗`, 'fehler');
                  resolve(false);
                }
              }).catch((error) => {
                console.error('[PruefplaenePanel] API-Fehler:', error);
                updateSchrittStatus(schrittIndex, 'fehler');
                updateStatus(`${schritt.bezeichnung} - Fehler ✗`, 'fehler');
                resolve(false);
              });
            }
            return current;
          });
        }, 100);
      });
    }
    
    // Kein Condition → Direkt API-Call (wartet bis zu 15 Minuten auf Backend)
    try {
      console.log(`[PruefplaenePanel] Starte Schritt: ${schritt.bezeichnung}`);
      const result = await executeStep(schritt.endpointUrl);
      
      if (result.ok) {
        updateSchrittStatus(schrittIndex, 'abgeschlossen');
        updateStatus(`${schritt.bezeichnung} ✓`, 'erfolg');
        console.log(`[PruefplaenePanel] Schritt erfolgreich: ${schritt.bezeichnung}`);
        return true;
      } else {
        updateSchrittStatus(schrittIndex, 'fehler');
        updateStatus(`${schritt.bezeichnung} - Fehler ✗`, 'fehler');
        console.error(`[PruefplaenePanel] Schritt fehlgeschlagen: ${schritt.bezeichnung}`);
        return false;
      }
    } catch (error) {
      console.error('[PruefplaenePanel] Fehler bei Schritt-Ausführung:', error);
      updateSchrittStatus(schrittIndex, 'fehler');
      updateStatus(`${schritt.bezeichnung} - Fehler ✗`, 'fehler');
      return false;
    }
  }, [updateSchrittStatus, updateStatus, zeigeCondition]);

  // ============================================
  // Prüfablauf starten
  // ============================================
  const startePruefablauf = useCallback(async () => {
    if (!ausgewaehlterPlan || simulationLaeuft) return;

    setSimulationLaeuft(true);
    abbruchRef.current = false;
    updateStatus(`${ausgewaehlterPlan.name} gestartet...`, 'info');
    
    // Alle Schritte zurücksetzen
    setAusgewaehlterPlan((prevPlan) => {
      if (!prevPlan) return null;
      return {
        ...prevPlan,
        schritte: prevPlan.schritte.map(s => ({ ...s, status: 'wartend' as PruefschrittStatus })),
      };
    });

    // Schritte nacheinander ausführen
    for (let i = 0; i < ausgewaehlterPlan.schritte.length; i++) {
      if (abbruchRef.current) {
        updateStatus('Prüfablauf abgebrochen', 'warnung');
        break;
      }
      
      setAktiverSchrittIndex(i);
      
      const erfolg = await fuehreSchrittAus(i, ausgewaehlterPlan);
      
      if (!erfolg) {
        updateStatus(`${ausgewaehlterPlan.name} fehlgeschlagen bei Schritt ${i + 1}`, 'fehler');
        setSimulationLaeuft(false);
        return;
      }
      
      // Kurze Pause zwischen Schritten
      await new Promise(r => setTimeout(r, 500));
    }

    if (!abbruchRef.current) {
      updateStatus(`${ausgewaehlterPlan.name} erfolgreich abgeschlossen ✓`, 'erfolg');
    }
    
    setSimulationLaeuft(false);
  }, [ausgewaehlterPlan, simulationLaeuft, updateStatus, fuehreSchrittAus]);

  // ============================================
  // Plan auswählen
  // ============================================
  const handlePlanAuswaehlen = useCallback((plan: Pruefplan) => {
    abbruchRef.current = true;
    setSimulationLaeuft(false);
    
    // Plan mit zurückgesetzten Status kopieren
    const planMitResetStatus: Pruefplan = {
      ...plan,
      schritte: plan.schritte.map((s) => ({ ...s, status: 'wartend' as PruefschrittStatus })),
    };
    
    setAusgewaehlterPlan(planMitResetStatus);
    setAktiverSchrittIndex(0);
    setAnsicht('aktiv');
    
    updateStatus(`${plan.name} ausgewählt`, 'erfolg');
  }, [updateStatus]);

  // ============================================
  // Zurück zur Liste
  // ============================================
  const handleZurueck = useCallback(() => {
    abbruchRef.current = true;
    setSimulationLaeuft(false);
    setConditionPopup({ sichtbar: false, nachricht: '', wartAufBestaetigung: false });
    
    setAnsicht('liste');
    setAusgewaehlterPlan(null);
    setAktiverSchrittIndex(0);
    
    updateStatus('Prüfplan auswählen', 'info');
  }, [updateStatus]);

  // ============================================
  // Schritt anklicken
  // ============================================
  const handleSchrittKlick = useCallback((schrittIndex: number) => {
    if (!simulationLaeuft) {
      setAktiverSchrittIndex(schrittIndex);
    }
  }, [simulationLaeuft]);

  // ============================================
  // Condition bestätigen
  // ============================================
  const handleConditionBestaetigen = useCallback(() => {
    setConditionPopup({ sichtbar: false, nachricht: '', wartAufBestaetigung: false });
  }, []);

  // ============================================
  // Render
  // ============================================
  
  // Lade-Status anzeigen
  if (ladeStatus === 'laden') {
    return (
      <div className="flex items-center justify-center p-8">
        <span className="text-gray-400">Prüfpläne werden geladen...</span>
      </div>
    );
  }

  if (ladeStatus === 'fehler') {
    return (
      <div className="flex items-center justify-center p-8">
        <span className="text-red-400">Fehler beim Laden der Prüfpläne</span>
      </div>
    );
  }

  if (ansicht === 'aktiv' && ausgewaehlterPlan) {
    return (
      <>
        <PruefplanAktiv
          pruefplan={ausgewaehlterPlan}
          aktiverSchrittIndex={aktiverSchrittIndex}
          onZurueck={handleZurueck}
          onSchrittKlick={handleSchrittKlick}
          simulationLaeuft={simulationLaeuft}
          onSimulationStarten={startePruefablauf}
        />
        
        <ConditionPopup
          sichtbar={conditionPopup.sichtbar}
          nachricht={conditionPopup.nachricht}
          onBestaetigen={handleConditionBestaetigen}
        />
      </>
    );
  }

  return (
    <PruefplanListe
      pruefplaene={pruefplaene}
      onPlanAuswaehlen={handlePlanAuswaehlen}
    />
  );
};

export default PruefplaenePanel;
