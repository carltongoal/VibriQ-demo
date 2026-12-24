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
  /** (m/s²)²/Hz */
  peakDensity: number;
  /** Peak PSD over the median PSD of the band. Not a signal-to-noise ratio. */
  peakToBackgroundDb: number;
  sampleRateHz: number;
  durationS: number;
  /** Mean peak frequency over the seven days up to this measurement. */
  sevenDayMeanHz: number;
}

/** Statistics over every stored measurement. A week is the seven days up to generatedAt. */
export interface SiteSummary {
  measurementCount: number;
  firstMeasurementAt: string | null;
  weekCount: number;
  weekMeanFreqHz: number | null;
  weekMeanPeakToBackgroundDb: number | null;
}

export interface ProcessingResult {
  id: string;
  siteId: string;
  timestamp: string;
  recordedAt?: string | null;
  status: ResultStatus;
  detail: string | null;
  peakFreqHz: number | null;
  peakToBackgroundDb: number | null;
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
  generatedAt: string;
  sites: Site[];
  summaries: Record<string, SiteSummary>;
  /** The latest 100 of each site, oldest first. */
  measurements: Record<string, Measurement[]>;
  alerts: Record<string, Alert[]>;
  systemStatus: SystemStatus;
}

export interface DashboardData extends DashboardResponse {
  results: ProcessingResult[];
}
