// ============================================
// Telemetrie Types - Main_Doku.json Format
// ============================================

export interface TelemetrieData {
  t: 'tele';
  ts: number;
  tick?: number; // Optionaler Zähler vom ESP32
  p: number[]; // Öldrücke [K1, K2, System, EDiff]
  g: string[]; // Gänge [Primär, Sekundär] z.B. ["2G", "3G"]
  r: number[]; // Drehzahlen [K1, K2, Ausgleich]
  m: number[]; // Motor [Antrieb, KWB1, KWB2]
  l: number[]; // Last/Temp [TempHydraulik, TempRadsatz, Auslastung]
  s: string; // Statusnachricht
}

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

export type ParameterZone = 'green' | 'orange' | 'red';
