// ============================================
// Parameter-Konfiguration aus Main_Doku.json
// Hardware-Limits (Zeilen 119-127)
// ============================================

export interface ParameterConfig {
  id: string;
  name: string;
  unit: string;
  min: number;
  max: number;
  green: [number, number];
  orange: [number, number];
  red: [number, number];
  priority: 'high' | 'low';
}

export const PARAMETER_CONFIGS: ParameterConfig[] = [
  // Öldrücke (p) - 0-60 bar
  {
    id: 'k1_oeldruck',
    name: 'K1 Öldruck',
    unit: 'bar',
    min: 0,
    max: 60,
    green: [0, 35],
    orange: [35, 50],
    red: [50, 60],
    priority: 'high',
  },
  {
    id: 'k2_oeldruck',
    name: 'K2 Öldruck',
    unit: 'bar',
    min: 0,
    max: 60,
    green: [0, 35],
    orange: [35, 50],
    red: [50, 60],
    priority: 'high',
  },
  {
    id: 'system_oeldruck',
    name: 'System Öldruck',
    unit: 'bar',
    min: 0,
    max: 60,
    green: [0, 35],
    orange: [35, 50],
    red: [50, 60],
    priority: 'high',
  },
  {
    id: 'ediff_oeldruck',
    name: 'EDiff Öldruck',
    unit: 'bar',
    min: 0,
    max: 60,
    green: [0, 35],
    orange: [35, 50],
    red: [50, 60],
    priority: 'high',
  },

  // Drehzahlen (r) - K1/K2/Ausgleich 0-1000
  {
    id: 'drehzahl_k1',
    name: 'Drehzahl K1',
    unit: 'U/min',
    min: 0,
    max: 1000,
    green: [0, 400],
    orange: [400, 800],
    red: [800, 1000],
    priority: 'high',
  },
  {
    id: 'drehzahl_k2',
    name: 'Drehzahl K2',
    unit: 'U/min',
    min: 0,
    max: 1000,
    green: [0, 400],
    orange: [400, 800],
    red: [800, 1000],
    priority: 'high',
  },
  {
    id: 'drehzahl_ausgleich',
    name: 'Ausgleich',
    unit: 'U/min',
    min: 0,
    max: 1000,
    green: [0, 400],
    orange: [400, 800],
    red: [800, 1000],
    priority: 'high',
  },

  // Motor (m) - Antrieb 0-3530, Bremsen 0-6 KW
  {
    id: 'drehzahl_antriebmotor',
    name: 'Antriebmotor',
    unit: 'U/min',
    min: 0,
    max: 3530,
    green: [0, 2000],
    orange: [2000, 3000],
    red: [3000, 3530],
    priority: 'high',
  },
  {
    id: 'kwb1',
    name: 'KWB1',
    unit: 'KW',
    min: 0,
    max: 6,
    green: [0, 2],
    orange: [2, 4],
    red: [4, 6],
    priority: 'low', // LOW PRIO aus Main_Doku.json
  },
  {
    id: 'kwb2',
    name: 'KWB2',
    unit: 'KW',
    min: 0,
    max: 6,
    green: [0, 2],
    orange: [2, 4],
    red: [4, 6],
    priority: 'low', // LOW PRIO aus Main_Doku.json
  },

  // Temperaturen/Last (l) - Temp 0-110°C, Auslastung 0-100%
  {
    id: 'oeltemp_hydraulik',
    name: 'Öltemp Hydraulik',
    unit: '°C',
    min: 0,
    max: 110,
    green: [0, 70],
    orange: [70, 90],
    red: [90, 110],
    priority: 'high',
  },
  {
    id: 'oeltemp_radsatz',
    name: 'Öltemp Radsatz',
    unit: '°C',
    min: 0,
    max: 110,
    green: [0, 70],
    orange: [70, 90],
    red: [90, 110],
    priority: 'high',
  },
  {
    id: 'pruefstand_auslastung',
    name: 'Prüfstand Auslastung',
    unit: '%',
    min: 0,
    max: 100,
    green: [0, 60],
    orange: [60, 80],
    red: [80, 100],
    priority: 'high',
  },
];

// Helper-Funktionen
export const getParameterConfig = (id: string): ParameterConfig | undefined =>
  PARAMETER_CONFIGS.find((p) => p.id === id);

export const getZone = (
  config: ParameterConfig,
  value: number
): 'green' | 'orange' | 'red' => {
  if (value >= config.red[0]) return 'red';
  if (value >= config.orange[0]) return 'orange';
  return 'green';
};

// Kategorisierte Parameter-Gruppen
export const oeldruckParams = PARAMETER_CONFIGS.filter((p) =>
  p.id.includes('oeldruck')
);
export const drehzahlParams = PARAMETER_CONFIGS.filter((p) =>
  p.id.includes('drehzahl')
);
export const motorParams = PARAMETER_CONFIGS.filter(
  (p) => p.id.includes('kwb') || p.id === 'drehzahl_antriebmotor'
);
export const tempLastParams = PARAMETER_CONFIGS.filter(
  (p) => p.id.includes('oeltemp') || p.id.includes('auslastung')
);

// High/Low Priority Filter
export const highPriorityParams = PARAMETER_CONFIGS.filter(
  (p) => p.priority === 'high'
);
export const lowPriorityParams = PARAMETER_CONFIGS.filter(
  (p) => p.priority === 'low'
);
