// ============================================
// API Konfiguration - ESP32 Backend
// ============================================

/**
 * Basis-URL des ESP32 Backends
 * Browser verbindet direkt (kein Proxy)
 */
export const API_BASE_URL = 'http://127.0.0.1:5000' as const;

/**
 * Request Timeout (15 Minuten)
 */
export const API_TIMEOUT_MS = 15 * 60 * 1000;

// ============================================
// API ENDPOINTS
// ============================================

/**
 * Verbindungs- und Session-Endpoints
 */
export const ENDPOINTS = {
  // Handshake: Initiale Verbindung herstellen und Session-ID erhalten
  HANDSHAKE: '/api/handshake',
  
  // IsAlive: Heartbeat-Stream (SSE)
  IS_ALIVE: '/api/isAlive',
  
  // Telemetrie-Stream (SSE)
  TELEMETRY: '/api/stream/telemetry',
  
  // Prüfpläne: Liste aller verfügbaren Prüfpläne
  PRUEFPLAENE: '/api/pruefplaene',
  
  // Kommandos: Manuelle Steuerung und Prüfschritt-Ausführung
  CMD: {
    // Manuellen Modus starten (GET) -> HTTP200: ok / ELSE: nok
    START_MANUAL: '/api/cmd/startManual',
    
    // Manuellen Modus beenden (GET) -> HTTP200: ok / ELSE: nok
    STOP_MANUAL: '/api/cmd/stopManual',
    
    // Gang setzen (POST mit Body: { primaergang: number }) -> HTTP200: OK / ELSE: nok
    SET_GEAR: '/api/cmd/setGear',
    
    // Frequenzumrichter Motor-Drehzahl setzen (POST mit Body: { drehzahl: number }) -> HTTP200: OK / ELSE: nok
    SET_MOTOR_FREQ: '/api/cmd/setFuMotorFreq',
    
    // Soft-Aus: Alle Aktionen stoppen (GET) -> HTTP200: ok / ELSE: nok
    STOP: '/api/cmd/stop',
    
    // Prüfschritt ausführen (GET, syncron! gibt 200er wenn fertig mit iO oder niO)
    EXECUTE: '/api/cmd/x',
  },
} as const;

// ============================================
// SESSION KONFIGURATION
// ============================================

/**
 * Session-Management Konfiguration
 */
export const SESSION_CONFIG = {
  /**
   * Time-To-Live: Session-Gültigkeit in Millisekunden (10 Sekunden)
   */
  ttlMs: 10000,
  
  /**
   * Poll-Intervall: Wie oft der IsAlive-Check erfolgen soll (3 Sekunden)
   */
  pollInterval: 3000,
  
  /**
   * LocalStorage Key für Session-Persistierung
   */
  storageKey: 'pruefstand_session',
} as const;

// ============================================
// FETCH KONFIGURATION
// ============================================

/**
 * Standard Fetch-Optionen für API-Requests
 */
export const FETCH_CONFIG = {
  mode: 'cors' as RequestMode,
  credentials: 'omit' as RequestCredentials,
  headers: {
    'Content-Type': 'application/json',
  },
} as const;

// ============================================
// TYPE HELPERS
// ============================================

/**
 * Vollständige URL bauen
 */
export const buildUrl = (endpoint: string): string => {
  return `${API_BASE_URL}${endpoint}`;
};

/**
 * URL mit Session-ID Parameter
 */
export const buildUrlWithSession = (endpoint: string, sessionId: string): string => {
  const url = new URL(endpoint, API_BASE_URL);
  url.searchParams.set('sid', sessionId);
  return url.toString();
};

/**
 * URL mit Query-Parametern bauen (für GET-Requests)
 * 
 * HINWEIS: Für POST-Requests (setGear, setMotorFreq) werden Parameter 
 * im Request-Body gesendet, NICHT als Query-Parameter!
 * 
 * Beispiel: buildUrlWithParams('/api/data', { id: 123 })
 * Ergebnis: '/api/data?id=123'
 */
export const buildUrlWithParams = (
  endpoint: string, 
  params: Record<string, string | number | boolean>
): string => {
  const queryString = Object.entries(params)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');
  
  return queryString ? `${endpoint}?${queryString}` : endpoint;
};
