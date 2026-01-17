// ============================================
// Services Index - Zentrale Exports
// ============================================

export { api, apiGet, apiPost } from './api';
export { 
  fetchPruefplaene, 
  doHandshake, 
  checkIsAlive,
  startManual,
  stopManual,
  setGear,
  setMotorFreq,
  stopAll,
  runSequence,
} from './api';

// SSE/Polling Services (Streaming)
export { 
  openTelemetryStream, 
  type TelemetryHandlers 
} from './telemetryService';

export { 
  openIsAliveStream,
  startIsAlivePolling,
  type IsAliveHandlers 
} from './isAliveService';

export { 
  startManual as cmdStartManual,
  stopManual as cmdStopManual,
  setGear as cmdSetGear,
  setMotorFreq as cmdSetMotorFreq,
  stopAll as cmdStop,
  executeStep,
  cmdXMitTimeout,
} from './api';

export { pruefplanService } from './PruefplanService';
export { webSocketService } from './WebSocketService';

// Types
export type { ApiResponse, ApiPruefplan, ApiPruefplanStep, ApiPruefplaeneResponse } from './api';
