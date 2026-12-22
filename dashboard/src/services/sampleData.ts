import type { DashboardData, ProcessingResult, TripData } from '../types';

const DAY_MS = 86_400_000;

/** Invented data for viewing the interface without a backend. */
export function createSampleData(now = Date.now()): DashboardData {
  const trips = (bridgeId: string, baseline: number, count: number): TripData[] =>
    Array.from({ length: count }, (_, i) => ({
      id: `${bridgeId}-${i}`,
      bridgeId,
      timestamp: new Date(now - (count - 1 - i) * DAY_MS).toISOString(),
      peakFreqHz: baseline + 0.125 * Math.round(Math.sin(i * 1.7)),
      peakPower: 0.004 + 0.001 * Math.sin(i),
      snrDb: 14 + 3 * Math.cos(i * 0.9),
      sampleRateHz: 100,
      durationS: 30,
    }));

  const tower = trips('sample-tower', 5, 30);
  const footbridge = trips('sample-footbridge', 2.5, 12);
  const results: ProcessingResult[] = [...tower, ...footbridge]
    .map((trip): ProcessingResult => ({
      id: trip.id,
      bridgeId: trip.bridgeId,
      timestamp: trip.timestamp,
      status: 'complete',
      detail: null,
      peakFreqHz: trip.peakFreqHz,
      snrDb: trip.snrDb,
      anomalyScore: null,
      processingTimeMs: 12,
    }))
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  return {
    bridges: [
      {
        id: 'sample-tower',
        name: 'Sample Tower',
        location: 'Invented data',
        baselineFreqHz: 5,
        status: 'UNASSESSED',
        lastUpdate: new Date(now).toISOString(),
      },
      {
        id: 'sample-footbridge',
        name: 'Sample Footbridge',
        location: 'Invented data',
        baselineFreqHz: null,
        status: 'UNASSESSED',
        lastUpdate: new Date(now).toISOString(),
      },
    ],
    trips: { 'sample-tower': tower, 'sample-footbridge': footbridge },
    alerts: { 'sample-tower': [], 'sample-footbridge': [] },
    systemStatus: { processingCount: 0, scoringEnabled: false, anomalyThreshold: null },
    results,
  };
}
