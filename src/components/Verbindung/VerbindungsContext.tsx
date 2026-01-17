// ============================================
// VerbindungsContext - Echte API-Integration
// Handshake (REST) + isAlive (SSE) nach Main_Doku.json
// ============================================

import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { api } from '../../services/api';
import { sessionManager } from '../../services/sessionManager';
import { openIsAliveStream } from '../../services/isAliveService';
import type { VerbindungsStatus, VerbindungsState } from './types';

// ============================================
// Context Interface
// ============================================
interface VerbindungsContextType {
  // State
  verbindung: VerbindungsState;
  laufzeit: string;
  
  // Computed
  istVerbunden: boolean;
  verbindetGerade: boolean;
  
  // Actions
  verbindungAufbauen: () => void;
  verbindungTrennen: () => void;
  fehlerZuruecksetzen: () => void;
}

// ============================================
// Initial State
// ============================================
const initialVerbindungsState: VerbindungsState = {
  status: 'getrennt',
  zeitpunktVerbunden: undefined,
  letzterFehler: undefined,
  verbindungsversuch: 0,
};

// ============================================
// Context erstellen
// ============================================
const VerbindungsContext = createContext<VerbindungsContextType | null>(null);

// ============================================
// Provider Component
// ============================================
interface VerbindungsProviderProps {
  children: React.ReactNode;
  onVerbunden?: () => void;
  onGetrennt?: () => void;
  onFehler?: (fehler: string) => void;
}

export const VerbindungsProvider: React.FC<VerbindungsProviderProps> = ({
  children,
  onVerbunden,
  onGetrennt,
  onFehler,
}) => {
  // ============================================
  // State
  // ============================================
  const [verbindung, setVerbindung] = useState<VerbindungsState>(initialVerbindungsState);
  const [laufzeit, setLaufzeit] = useState<string>('00:00:00');
  
  // Refs für Cleanup
  const closeIsAliveStreamRef = useRef<(() => void) | null>(null);
  const laufzeitIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const retryCountRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ============================================
  // Computed Values
  // ============================================
  const istVerbunden = verbindung.status === 'verbunden';
  const verbindetGerade = verbindung.status === 'verbindet';

  // ============================================
  // Laufzeit-Timer
  // ============================================
  useEffect(() => {
    if (laufzeitIntervalRef.current) {
      clearInterval(laufzeitIntervalRef.current);
      laufzeitIntervalRef.current = null;
    }

    if (verbindung.status === 'verbunden' && verbindung.zeitpunktVerbunden) {
      const updateLaufzeit = () => {
        const jetzt = new Date();
        const diff = jetzt.getTime() - verbindung.zeitpunktVerbunden!.getTime();
        
        const stunden = Math.floor(diff / 3600000);
        const minuten = Math.floor((diff % 3600000) / 60000);
        const sekunden = Math.floor((diff % 60000) / 1000);
        
        setLaufzeit(
          `${stunden.toString().padStart(2, '0')}:` +
          `${minuten.toString().padStart(2, '0')}:` +
          `${sekunden.toString().padStart(2, '0')}`
        );
      };

      updateLaufzeit();
      laufzeitIntervalRef.current = setInterval(updateLaufzeit, 1000);
    } else {
      setLaufzeit('00:00:00');
    }

    return () => {
      if (laufzeitIntervalRef.current) {
        clearInterval(laufzeitIntervalRef.current);
      }
    };
  }, [verbindung.status, verbindung.zeitpunktVerbunden]);

  // ============================================
  // isAlive Heartbeat (SSE)
  // ============================================
  const stoppeIsAlive = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    
    if (closeIsAliveStreamRef.current) {
      closeIsAliveStreamRef.current();
      closeIsAliveStreamRef.current = null;
    }
  }, []);

  const handleConnectionLost = useCallback(() => {
    stoppeIsAlive();
    if (isMountedRef.current) {
      setVerbindung({
        status: 'getrennt',
        zeitpunktVerbunden: undefined,
        letzterFehler: 'Verbindung verloren',
        verbindungsversuch: 0,
      });
      onFehler?.('Verbindung verloren');
      onGetrennt?.();
    }
  }, [stoppeIsAlive, onFehler, onGetrennt]);

  const starteIsAlive = useCallback(() => {
    stoppeIsAlive();
    retryCountRef.current = 0;

    console.log('[Verbindung] isAlive Polling gestartet');

    try {
      // Nutze den neuen isAliveService (Polling-basiert)
      const closeStream = openIsAliveStream({
        onOpen: () => {
          console.log('[Verbindung] isAlive Polling gestartet');
          retryCountRef.current = 0;
        },
        
        onHeartbeat: (data) => {
          // Akzeptiere verschiedene Response-Formate:
          // 1. String "ok"
          // 2. JSON { ok: true }
          const isOk = data === 'ok' || 
                       (typeof data === 'string' && data.trim() === 'ok') ||
                       (typeof data === 'object' && data?.ok === true);
          
          if (isOk) {
            // Alles OK - Heartbeat empfangen
            retryCountRef.current = 0;
          } else {
            console.warn('[Verbindung] isAlive unerwartete Antwort:', data);
          }
        },
        
        onError: (err) => {
          console.error('[Verbindung] isAlive Polling-Fehler:', err);
          retryCountRef.current++;

          if (retryCountRef.current >= 3) {
            // Nach 3 Fehlern → Connection Lost
            handleConnectionLost();
          } else {
            // Fehler → Reconnect in 10 Sekunden
            console.log(`[Verbindung] isAlive Reconnect (${retryCountRef.current}/3) in 10s...`);
            
            if (closeIsAliveStreamRef.current) {
              closeIsAliveStreamRef.current();
              closeIsAliveStreamRef.current = null;
            }
            
            reconnectTimeoutRef.current = setTimeout(() => {
              if (isMountedRef.current) {
                starteIsAlive();
              }
            }, 10000);
          }
        },
        
        onClose: () => {
          console.log('[Verbindung] isAlive Polling gestoppt');
        }
      });
      
      closeIsAliveStreamRef.current = closeStream;
      
    } catch (err) {
      console.error('[Verbindung] isAlive EventSource-Fehler:', err);
      retryCountRef.current++;
      
      if (retryCountRef.current >= 3) {
        handleConnectionLost();
      }
    }
  }, [stoppeIsAlive, handleConnectionLost]);

  // ============================================
  // Handshake durchführen
  // ============================================
  const verbindungAufbauen = useCallback(async () => {
    if (verbindung.status === 'verbindet') return;

    console.log('[Verbindung] Starte Handshake...');
    setVerbindung((prev) => ({
      ...prev,
      status: 'verbindet',
      letzterFehler: undefined,
      verbindungsversuch: (prev.verbindungsversuch || 0) + 1,
    }));

    try {
      const response = await api<any>('/api/handshake', 'GET');

      if (!isMountedRef.current) return;

      console.log('[Verbindung] Handshake Response:', response);
      console.log('[Verbindung] Response Status:', response.status, 'OK:', response.ok);
      console.log('[Verbindung] Response Data:', response.data);

      // Prüfe auf BUSY (muss Retry)
      if (response.data === 'BUSY' || response.data?.status === 'BUSY') {
        console.log('[Verbindung] Backend BUSY, retry in 1s...');
        setTimeout(() => {
          if (isMountedRef.current) {
            verbindungAufbauen();
          }
        }, 1000);
        return;
      }

      // HTTP 200 = Erfolgreich! (INIT oder JSON mit ok:true)
      if (response.ok && response.status === 200) {
        console.log('[Verbindung] ✅ Handshake erfolgreich!');
        
        // Session-ID speichern falls vorhanden
        if (response.data?.sid) {
          console.log('[Verbindung] Session-ID:', response.data.sid);
          sessionManager.saveSession({
            sid: response.data.sid,
            ttlMs: response.data.ttlMs ?? 300000, // Default 5 Minuten
            megaOnline: response.data.megaOnline ?? true,
          });
        }
        
        setVerbindung({
          status: 'verbunden',
          zeitpunktVerbunden: new Date(),
          letzterFehler: undefined,
          verbindungsversuch: 0,
        });

        // isAlive Heartbeat starten
        starteIsAlive();
        onVerbunden?.();
      } else {
        // Anderer Fehler
        throw new Error(`Handshake fehlgeschlagen: Status ${response.status}, Data: ${JSON.stringify(response.data)}`);
      }
    } catch (err: any) {
      console.error('[Verbindung] Handshake-Fehler:', err);
      if (isMountedRef.current) {
        const fehlerNachricht = 'Handshake fehlgeschlagen';
        setVerbindung({
          status: 'getrennt',
          zeitpunktVerbunden: undefined,
          letzterFehler: fehlerNachricht,
          verbindungsversuch: 0,
        });
        onFehler?.(fehlerNachricht);
      }
    }
  }, [verbindung.status, starteIsAlive, onVerbunden, onFehler]);

  // ============================================
  // Verbindung trennen
  // ============================================
  const verbindungTrennen = useCallback(() => {
    console.log('[Verbindung] Trenne Verbindung...');
    stoppeIsAlive();
    retryCountRef.current = 0;

    // Session löschen
    sessionManager.clearSession();

    setVerbindung(initialVerbindungsState);
    setLaufzeit('00:00:00');
    
    onGetrennt?.();
  }, [stoppeIsAlive, onGetrennt]);

  // ============================================
  // Fehler zurücksetzen
  // ============================================
  const fehlerZuruecksetzen = useCallback(() => {
    setVerbindung((prev) => ({
      ...prev,
      letzterFehler: undefined,
    }));
  }, []);

  // ============================================
  // Cleanup bei Unmount
  // ============================================
  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
      stoppeIsAlive();
      if (laufzeitIntervalRef.current) {
        clearInterval(laufzeitIntervalRef.current);
      }
    };
  }, [stoppeIsAlive]);

  // ============================================
  // Context Value
  // ============================================
  const contextValue: VerbindungsContextType = {
    verbindung,
    laufzeit,
    istVerbunden,
    verbindetGerade,
    verbindungAufbauen,
    verbindungTrennen,
    fehlerZuruecksetzen,
  };

  return (
    <VerbindungsContext.Provider value={contextValue}>
      {children}
    </VerbindungsContext.Provider>
  );
};

// ============================================
// Custom Hook für einfachen Zugriff
// ============================================
export const useVerbindung = (): VerbindungsContextType => {
  const context = useContext(VerbindungsContext);
  
  if (!context) {
    throw new Error(
      'useVerbindung muss innerhalb eines VerbindungsProviders verwendet werden'
    );
  }
  
  return context;
};

// ============================================
// Export Context für Tests
// ============================================
export { VerbindungsContext };
