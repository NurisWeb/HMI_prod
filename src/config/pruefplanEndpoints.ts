// ============================================
// Prüfplan Endpoint Mapping
// ============================================

/**
 * Manuelles Mapping: Plan-Name → CMD-Endpoint
 * WICHTIG: Diese Namen müssen EXAKT mit dem Backend übereinstimmen!
 */
const PLAN_TO_ENDPOINT: Record<string, string> = {
  // Backend gibt deutsche Namen, Endpoints sind englisch
  'Sensorvalidierung': '/api/cmd/seqsensorvalidation',
  'Kupplungs-Öldrucktest': '/api/cmd/seqclutchoilpressuretest',
  // Weitere Pläne werden hier hinzugefügt wenn Backend erweitert wird
  // 'Gangschalttest': '/api/cmd/seqgearshifttest',  // Noch nicht im Backend
  // 'Temperaturtest': '/api/cmd/seqtemperaturetest', // Noch nicht im Backend
  // 'Druckhaltetest': '/api/cmd/seqpressuretest',    // Noch nicht im Backend
};

/**
 * Findet den Endpoint für einen Prüfplan-Namen
 * Verwendet exaktes Mapping statt Fuzzy-Matching (zuverlässiger!)
 */
export const findEndpointForPlan = (planName: string): string | null => {
  const endpoint = PLAN_TO_ENDPOINT[planName];
  
  if (endpoint) {
    console.log(`[EndpointMatcher] ✅ Plan "${planName}" → ${endpoint}`);
    return endpoint;
  }
  
  console.warn(`[EndpointMatcher] ❌ Kein Endpoint für Plan "${planName}"`);
  console.warn(`[EndpointMatcher]    Verfügbare Pläne:`, Object.keys(PLAN_TO_ENDPOINT));
  return null;
};

/**
 * Prüft ob für einen Plan ein Endpoint existiert
 */
export const hasEndpoint = (planName: string): boolean => {
  return findEndpointForPlan(planName) !== null;
};

/**
 * Fügt einen neuen Endpoint zur Liste hinzu (für zukünftige Erweiterungen)
 */
export const registerEndpoint = (endpoint: string): void => {
  if (!AVAILABLE_ENDPOINTS.includes(endpoint)) {
    AVAILABLE_ENDPOINTS.push(endpoint);
    console.log(`[EndpointMatcher] Neuer Endpoint registriert: ${endpoint}`);
  }
};
