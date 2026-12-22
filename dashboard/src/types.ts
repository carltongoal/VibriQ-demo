// Mirrors backend/app/models.py.

export type BridgeStatus = 'UNASSESSED' | 'OK' | 'WARNING';
export type ResultStatus = 'processing' | 'complete' | 'rejected' | 'failed';

export interface Bridge {
  id: string;
  name: string;
  location: string;
  baselineFreqHz: number | null;
  status: BridgeStatus;
  lastUpdate: string | null;
}

export interface TripData {
  id: string;
  bridgeId: string;
  timestamp: string;
  peakFreqHz: number;
  peakPower: number;
  snrDb: number;
  sampleRateHz: number;
  durationS: number;
}

export interface ProcessingResult {
  id: string;
  bridgeId: string;
  timestamp: string;
  status: ResultStatus;
  detail: string | null;
  peakFreqHz: number | null;
  snrDb: number | null;
  anomalyScore: number | null;
  processingTimeMs: number | null;
}

export interface Alert {
  id: number;
  bridgeId: string;
  timestamp: string;
  type: string;
  message: string;
}

export interface SystemStatus {
  processingCount: number;
  scoringEnabled: boolean;
  anomalyThreshold: number | null;
}

export interface DashboardResponse {
  bridges: Bridge[];
  trips: Record<string, TripData[]>;
  alerts: Record<string, Alert[]>;
  systemStatus: SystemStatus;
}

export interface DashboardData extends DashboardResponse {
  results: ProcessingResult[];
}
