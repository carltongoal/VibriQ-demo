// Mirrors backend/app/schemas.py.

export interface Session {
  user: { id: string; email: string };
  csrfToken: string;
  expiresAt: string;
}

export type SiteStatusName = 'UNASSESSED' | 'OK' | 'WARNING';
export type ResultStatus = 'processing' | 'complete' | 'rejected' | 'failed';

export interface Site {
  id: string;
  name: string;
  location: string;
  baselineFreqHz: number | null;
  status: SiteStatusName;
  lastUpdate: string | null;
}

export interface Measurement {
  id: string;
  siteId: string;
  timestamp: string;
  peakFreqHz: number;
  peakPower: number;
  snrDb: number;
  sampleRateHz: number;
  durationS: number;
  sevenDayMeanHz?: number | null;
}

export interface ProcessingResult {
  id: string;
  siteId: string;
  timestamp: string;
  recordedAt?: string | null;
  status: ResultStatus;
  detail: string | null;
  peakFreqHz: number | null;
  snrDb: number | null;
  anomalyScore: number | null;
  processingTimeMs: number | null;
}

export interface Alert {
  id: number;
  measurementId: string;
  siteId: string;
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
  sites: Site[];
  measurements: Record<string, Measurement[]>;
  alerts: Record<string, Alert[]>;
  systemStatus: SystemStatus;
}

export interface DashboardData extends DashboardResponse {
  results: ProcessingResult[];
}
