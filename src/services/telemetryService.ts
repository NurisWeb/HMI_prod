// ============================================
// Telemetry Service - Direkte Verbindung zum ESP32
// ============================================

import { ENDPOINTS, API_BASE_URL } from '../config/apiConfig';

export type TelemetryHandlers = {
  onOpen?: () => void;
  onMessage: (data: any) => void;
  onKeepalive?: () => void;
  onError?: (err: any) => void;
  onClose?: () => void;
};

export function openTelemetryStream(handlers: TelemetryHandlers): () => void {
  const url = `${API_BASE_URL}${ENDPOINTS.TELEMETRY}`;
  
  console.log('🔵 [Telemetry] Verbinde zu:', url);
  console.log('🔵 [Telemetry] API_BASE_URL:', API_BASE_URL);
  console.log('🔵 [Telemetry] ENDPOINTS.TELEMETRY:', ENDPOINTS.TELEMETRY);
  
  const eventSource = new EventSource(url);
  
  eventSource.onopen = () => {
    console.log('[Telemetry] ✅ SSE verbunden');
    handlers.onOpen?.();
  };
  
  // Telemetry Event
  eventSource.addEventListener('telemetry', (event: any) => {
    try {
      const data = JSON.parse(event.data);
      handlers.onMessage(data);
    } catch (err) {
      console.warn('[Telemetry] JSON Parse Fehler (telemetry event):', event.data);
    }
  });
  
  // Keepalive Event
  eventSource.addEventListener('keepalive', () => {
    // Keepalive empfangen - keine Aktion nötig
    handlers.onKeepalive?.();
  });
  
  // SelaminAleykum Event
  eventSource.addEventListener('SelaminAleykum', () => {
    // Custom Event - keine Aktion nötig
  });
  
  eventSource.onerror = (err) => {
    console.error('[Telemetry] SSE Fehler:', err);
    handlers.onError?.(err);
  };
  
  // Cleanup
  return () => {
    console.log('[Telemetry] Schließe SSE-Verbindung');
    eventSource.close();
    handlers.onClose?.();
  };
}
