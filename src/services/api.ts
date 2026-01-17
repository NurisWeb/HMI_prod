/**
 * services/api.ts
 * 
 * API-Wrapper für Frontend - Implementierung gemäß Main_Doku.json
 * 
 * Wichtige Endpunkte:
 * - /api/handshake - Initialisierung (GET)
 * - /api/isAlive - Heartbeat (GET)
 * - /api/pruefplaene - Prüfpläne abrufen (GET)
 * - /api/stream/telementry - Telemetrie-Stream (EventSource - siehe telemetryService.ts)
 * - /api/cmd/* - Kommandos (GET oder POST, siehe Doku)
 */

import { sessionManager } from './sessionManager';
 import { API_BASE_URL, API_TIMEOUT_MS } from '../config/apiConfig';

// === KONFIGURATION ===
const API_BASE = API_BASE_URL; // Zentrale Konfiguration aus apiConfig.ts
const TIMEOUT_MS = API_TIMEOUT_MS;

// === API Response Type ===
export interface ApiResponse<T = any> {
  ok: boolean;
  status: number;
  data: T;
}

// === API Response Types ===
// Prüfplan aus der API - Backend liefert: { id, name, desc }
export interface ApiPruefplan {
  id: number;
  name: string;
  desc: string; // Beschreibung des Schritts
}

// API Response für /api/pruefplaene
export interface ApiPruefplaeneResponse {
  t: 'plans';
  plans: ApiPruefplan[];
}

// === Haupt-API Funktion ===
export const api = async <T = any>(
  endpoint: string,
  method: string = 'GET',
  body?: any
): Promise<ApiResponse<T>> => {
  // Echte API mit 15 Minuten Timeout
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);
  
  try {
    const fullUrl = `${API_BASE}${endpoint}`;
    console.log(`[API] ${method} ${fullUrl}`); // Debug-Log
    
    // Headers nur bei POST/PUT/PATCH mit Body setzen (vermeidet Preflight bei GET)
    const headers: Record<string, string> = {};
    if (body && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
      headers['Content-Type'] = 'application/json';
    }
    
    const response = await fetch(fullUrl, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      mode: 'cors',
      credentials: 'omit'
    });
    
    clearTimeout(timeoutId);
    
    // Content-Type prüfen und entsprechend parsen
    const contentType = response.headers.get('content-type') || '';
    let data: any;
    
    if (contentType.includes('application/json')) {
      data = await response.json();
    } else {
      // Fallback: Text parsen
      const text = await response.text();
      try {
        // Versuche trotzdem JSON zu parsen (manche APIs senden JSON ohne korrekten Header)
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    
    return {
      ok: response.ok,
      status: response.status,
      data: data as T,
    };
  } catch (error: any) {
    clearTimeout(timeoutId);
    
    // Timeout abgefangen
    if (error.name === 'AbortError') {
      console.error('API Timeout nach 15 Minuten');
      return {
        ok: false,
        status: 408,
        data: { error: 'Zeitüberschreitung', message: 'Anfrage nach 15 Minuten abgebrochen' } as T,
      };
    }
    
    console.error('API Error:', error);
    return {
      ok: false,
      status: 0,
      data: { error: 'Network error' } as T,
    };
  }
};

// === Convenience-Methoden ===
export const apiGet = <T = any>(endpoint: string) => 
  api<T>(endpoint, 'GET');

export const apiPost = <T = any>(endpoint: string, body?: any) => 
  api<T>(endpoint, 'POST', body);

// === Spezifische API-Aufrufe gemäß Main_Doku.json ===

/**
 * /api/pruefplaene - GET-Anfrage
 * Gibt Prüfpläne zurück im Format { t: 'plans', plans: [...] }
 */
export const fetchPruefplaene = () => 
  apiGet<ApiPruefplaeneResponse>('/api/pruefplaene');

/**
 * /api/handshake - GET
 * Backend: GET /api/handshake
 * Response: { ok: true, sid: "xxx", ttlMs: 10000, megaOnline: true, sessions: 1 }
 */
export const doHandshake = () => 
  apiGet('/api/handshake');

/**
 * /api/isAlive - GET mit sid Query-Parameter
 * Backend: GET /api/isAlive?sid=xxx
 * Response: { ok: true, n: 123, ttlMs: 10000, megaOnline: true, sessions: 1 }
 */
export const checkIsAlive = (sid: string) => 
  apiGet(`/api/isAlive?sid=${encodeURIComponent(sid)}`);

/**
 * /api/cmd/startManual - GET
 * Response: HTTP200: ok / ELSE: nok
 */
export const startManual = () => 
  apiGet('/api/cmd/startManual');

/**
 * /api/cmd/stopManual - GET
 * Response: HTTP200: ok / ELSE: nok
 */
export const stopManual = () => 
  apiGet('/api/cmd/stopManual');

/**
 * /api/cmd/setGear - GET mit gear als Query-Parameter
 * Backend: GET /api/cmd/setGear?gear=N&sid=xxx
 * Gültige Gänge: N, R, 1, 2, 3, 4, 5, 6, 7
 * Response: { ok: true } / { ok: false, error: "..." }
 */
export const setGear = (gear: string | number, sid?: string) => {
  // Gear in String konvertieren und dann uppercase
  const gearStr = String(gear).toUpperCase();
  const params = new URLSearchParams({ gear: gearStr });
  if (sid) params.set('sid', sid);
  return apiGet(`/api/cmd/setGear?${params.toString()}`);
};

/**
 * /api/cmd/setFuMotorFreq - GET mit rpm als Query-Parameter
 * Backend: GET /api/cmd/setFuMotorFreq?rpm=1500
 * Response: { ok: true }
 */
export const setMotorFreq = (rpm: number) => 
  apiGet(`/api/cmd/setFuMotorFreq?rpm=${rpm}`);

/**
 * /api/cmd/stop - GET
 * Response: HTTP200: ok / ELSE: nok
 */
export const stopAll = () => 
  apiGet('/api/cmd/stop');

/**
 * /api/cmd/x - Prüfplan-Sequenz ausführen (syncron!)
 * Gibt 200er wenn fertig. 200er hat entweder iO oder niO
 */
export const runSequence = (endpointUrl: string) => 
  apiGet(endpointUrl);

/**
 * /api/cmd/x - Prüfplan-Sequenz ausführen mit erweiterter Response
 * Response: { ok: boolean, result: 'iO' | 'niO', message?: string }
 */
export const executeStep = async (endpointUrl: string): Promise<{
  ok: boolean;
  result: 'iO' | 'niO' | null;
  message?: string;
}> => {
  const response = await api(endpointUrl, 'GET');
  const result = response.data?.result;
  
  return { 
    ok: response.ok && response.data?.ok === true,
    result: result === 'iO' ? 'iO' : result === 'niO' ? 'niO' : null,
    message: response.data?.message,
  };
};

/**
 * /api/cmd/x mit 15 Minuten Timeout
 * Response: { ok: boolean, result: 'iO' | 'niO' | null, timedOut: boolean }
 */
export const cmdXMitTimeout = async (): Promise<{
  ok: boolean;
  result: 'iO' | 'niO' | null;
  timedOut: boolean;
}> => {
  const response = await api('/api/cmd/x', 'GET');
  
  if (response.status === 408) {
    return { ok: false, result: null, timedOut: true };
  }
  
  const result = response.data?.result;
  
  return { 
    ok: response.ok && response.data?.ok === true,
    result: result === 'iO' ? 'iO' : result === 'niO' ? 'niO' : null,
    timedOut: false,
  };
};

/**
 * Response-Status prüfen für UI-Logik
 */
export type AntwortStatus = 'ok' | 'warten' | 'fehler';

export const pruefeAntwort = (response: ApiResponse): AntwortStatus => {
  if (response.ok && response.status === 200 && response.data?.ok === true) {
    return 'ok';
  }
  
  if (response.data?.status === 'busy' || response.data?.status === 'wait') {
    return 'warten';
  }
  
  return 'fehler';
};
