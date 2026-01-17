// ============================================
// useTelemetrie Hook - SSE Telemetrie nach Main_Doku.json
// Telemetry braucht KEINE SID!
// ============================================

import { useEffect, useState, useCallback, useRef } from 'react';
import type { TelemetrieData, ParameterConfig } from '../types/telemetrie.types';
import {
  PARAMETER_CONFIGS,
  getParameterConfig,
  getZone,
  oeldruckParams,
  drehzahlParams,
  motorParams,
  tempLastParams,
  highPriorityParams,
  lowPriorityParams,
} from '../config/parameterConfig';
import { openTelemetryStream } from '../services/telemetryService';

interface UseTelemetrieOptions {
  reconnect?: boolean;
  reconnectInterval?: number;
}

interface UseTelemetrieReturn {
  daten: TelemetrieData | null;
  isLoading: boolean;
  isConnected: boolean;
  error: string | null;
  
  // Parameter-Configs (statisch)
  configs: ParameterConfig[];
  getConfig: (id: string) => ParameterConfig | undefined;
  getZone: (config: ParameterConfig, value: number) => 'green' | 'orange' | 'red';
  
  // Kategorisierte Parameter
  oeldruckParams: ParameterConfig[];
  drehzahlParams: ParameterConfig[];
  motorParams: ParameterConfig[];
  tempLastParams: ParameterConfig[];
  highPriorityParams: ParameterConfig[];
  lowPriorityParams: ParameterConfig[];
}

export const useTelemetrie = (options: UseTelemetrieOptions = {}): UseTelemetrieReturn => {
  const {
    reconnect = true,
    reconnectInterval = 10000, // 10 Sekunden
  } = options;

  const [daten, setDaten] = useState<TelemetrieData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const closeStreamRef = useRef<(() => void) | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const connect = useCallback(() => {
    // Cleanup existing connection
    if (closeStreamRef.current) {
      closeStreamRef.current();
      closeStreamRef.current = null;
    }

    try {
      console.log('[Telemetrie] Öffne SSE-Stream...');
      
      // Nutze den telemetryService (KEINE SID nötig!)
      const closeStream = openTelemetryStream({
        onOpen: () => {
          console.log('[Telemetrie] SSE verbunden');
          setIsConnected(true);
          setIsLoading(false);
          setError(null);
        },
        
        onMessage: (data) => {
          // Validierung: Muss Main_Doku.json Format haben (t: "tele")
          if (data && typeof data === 'object' && data.t === 'tele') {
            
            // TRANSFORMATION: ESP32 sendet falsches Format → Main_Doku.json Format
            // ESP32 Format: oilPressure, clutch1Pressure, clutch2Pressure, systemOilPressure, ediffOilPressure
            // Main_Doku: p: [K1, K2, System, EDiff]
            
            const transformed: TelemetrieData = {
              t: 'tele',
              ts: data.ts || Date.now(),
              tick: data.tick || 0,
              
              // p: [K1 Öldruck, K2 Öldruck, System Öldruck, EDiff Öldruck]
              p: [
                data.clutch1Pressure || 0,                                    // K1 Kupplung 1
                data.clutch2Pressure || 0,                                    // K2 Kupplung 2
                data.oilPressure || data.systemOilPressure || 0,             // System
                data.ediffOilPressure || data.ediffPressure || 0             // EDiff
              ],
              
              // r: [Drehzahl K1, Drehzahl K2, Drehzahl Ausgleich]
              r: [
                data.rpmK1 || data.drehzahlK1 || 0,
                data.rpmK2 || data.drehzahlK2 || 0,
                data.rpmAusgleich || data.drehzahlAusgleich || 0
              ],
              
              // m: [Drehzahl Antriebmotor, KWB1, KWB2]
              m: [
                data.rpm || data.motorRpm || 0,
                data.kwb1 || data.brakeKW1 || 0,
                data.kwb2 || data.brakeKW2 || 0
              ],
              
              // l: [Öltemp Hydraulik, Öltemp Radsatz, Prüfstand Auslastung]
              l: [
                data.oilTemp || data.oilTemperature || 0,
                data.gearboxTemp || data.radsatzTemp || 0,
                data.auslastung || data.load || 0
              ],
              
              // g: [Primärgang, Sekundärgang]
              g: data.g || data.gears || ['N', ''],
              
              // s: Status-Nachricht
              s: data.s || data.status || ''
            };
            
            setDaten(transformed);
            setError(null);
          } else {
            console.warn('[Telemetrie] Ungültiges Datenformat:', data);
          }
        },
        
        onError: (err) => {
          console.error('[Telemetrie] SSE Fehler:', err);
          setIsConnected(false);
          setError('Verbindung verloren');
          
          // Cleanup
          if (closeStreamRef.current) {
            closeStreamRef.current();
            closeStreamRef.current = null;
          }
          
          // Auto-Reconnect
          if (reconnect) {
            console.log(`[Telemetrie] Reconnect in ${reconnectInterval}ms...`);
            reconnectTimeoutRef.current = setTimeout(() => {
              connect();
            }, reconnectInterval);
          }
        },
        
        onClose: () => {
          console.log('[Telemetrie] SSE geschlossen');
          setIsConnected(false);
        }
      });
      
      closeStreamRef.current = closeStream;
      
    } catch (e) {
      console.error('[Telemetrie] EventSource-Fehler:', e);
      setError('Verbindung fehlgeschlagen');
      setIsLoading(false);
      setIsConnected(false);
    }
  }, [reconnect, reconnectInterval]);

  const disconnect = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    
    if (closeStreamRef.current) {
      closeStreamRef.current();
      closeStreamRef.current = null;
    }
    
    setIsConnected(false);
    setIsLoading(false);
  }, []);

  // Auto-Connect on Mount
  useEffect(() => {
    connect();
    
    return () => {
      disconnect();
    };
  }, [connect, disconnect]);

  return {
    daten,
    isLoading,
    isConnected,
    error,
    
    // Parameter-Configs (statisch)
    configs: PARAMETER_CONFIGS,
    getConfig: getParameterConfig,
    getZone,
    
    // Kategorisierte Parameter
    oeldruckParams,
    drehzahlParams,
    motorParams,
    tempLastParams,
    highPriorityParams,
    lowPriorityParams,
  };
};

export default useTelemetrie;
