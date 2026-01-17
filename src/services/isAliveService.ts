// ============================================
// isAlive Service - Polling-basiert (KEIN SSE!)
// Direkte Verbindung zum ESP32
// ============================================

import { sessionManager } from './sessionManager';
import { ENDPOINTS, SESSION_CONFIG, API_BASE_URL } from '../config/apiConfig';

export type IsAliveHandlers = {
  onOpen?: () => void;
  onHeartbeat: (data: any) => void;
  onError?: (err: any) => void;
  onClose?: () => void;
};

/**
 * Startet isAlive-Polling zum ESP32-Backend
 * URL: http://192.168.4.1/api/isAlive?sid=xxx
 * Polling-Intervall: 3 Sekunden (SESSION_CONFIG.pollInterval)
 */
export function startIsAlivePolling(handlers: IsAliveHandlers): () => void {
  const sid = sessionManager.getSessionId();
  
  if (!sid) {
    console.error('[isAlive] Keine Session-ID vorhanden!');
    handlers.onError?.(new Error('Keine Session-ID'));
    return () => {};
  }
  
  // Direkte URL zum ESP32
  const url = `${API_BASE_URL}${ENDPOINTS.IS_ALIVE}?sid=${encodeURIComponent(sid)}`;
  
  console.log('[isAlive] Starte Polling (alle 3s):', url);
  
  let isRunning = true;
  let timeoutId: NodeJS.Timeout | null = null;
  
  // Polling-Funktion
  const poll = async () => {
    if (!isRunning) return;
    
    try {
      const response = await fetch(url, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
      });
      
      if (response.ok) {
        const data = await response.json();
        console.log('[isAlive] ✅ Heartbeat:', data);
        handlers.onHeartbeat(data);
      } else {
        console.warn('[isAlive] ⚠️ HTTP Fehler:', response.status);
        handlers.onError?.(new Error(`HTTP ${response.status}`));
      }
    } catch (err) {
      console.error('[isAlive] ❌ Polling Fehler:', err);
      handlers.onError?.(err);
    }
    
    // Nächstes Poll planen
    if (isRunning) {
      timeoutId = setTimeout(poll, SESSION_CONFIG.pollInterval);
    }
  };
  
  // Polling gestartet
  handlers.onOpen?.();
  poll();
  
  // Cleanup-Funktion
  return () => {
    console.log('[isAlive] Stoppe Polling');
    isRunning = false;
    if (timeoutId) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
    handlers.onClose?.();
  };
}

/**
 * Alias für Kompatibilität mit bestehendem Code
 */
export const openIsAliveStream = startIsAlivePolling;
