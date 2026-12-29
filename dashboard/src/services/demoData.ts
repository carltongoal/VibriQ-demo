import { formatChange } from '../format';
import type { DashboardData, Measurement, ProcessingResult, Site } from '../types';

const HOUR_MS = 3_600_000;
const SEED = 33;

const SITE_ID = 'nancy-rothwell';
const BASELINE_HZ = 1.492;
const DEMO_LIMIT = 0.01;
const TYPICAL_HZ = 1.489;
const TYPICAL_SNR_DB = 19;
const DAYS = 31;

const REJECTED: [day: number, hour: number, detail: string][] = [
  [4, 12.6, 'Recording lasts 9.8 s; at least 16 s is needed'],
  [11, 16.9, 'No frequency stands out from the background vibration'],
  [30, 13.2, 'Recording was interrupted for 0.42 s'],
];

/** Local time on a day of December 2025. */
const december = (day: number, hour: number) => new Date(2025, 11, day).getTime() + hour * HOUR_MS;

/** Seeded normal values, so that every visit shows the same readings. Limited to ±2.2. */
function seededNormal(seed: number): () => number {
  let state = seed;
  const uniform = () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return (state + 1) / (2 ** 32 + 1);
  };
  return () => {
    const value = Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
    return Math.min(Math.max(value, -2.2), 2.2);
  };
}

/**
 * Follows the influences that move a building's frequency by a few per cent: temperature, which
 * drifts over days, the mass of its occupants on weekdays, and wind, which excites the structure
 * and slightly softens its response.
 */
function simulate(normal: () => number): Measurement[] {
  const measurements: Measurement[] = [];
  let temperature = 0;
  for (let day = 1; day <= DAYS; day++) {
    temperature = 0.82 * temperature + 0.0036 * normal();
    const weekend = [0, 6].includes(new Date(2025, 11, day).getDay());
    const wind = Math.abs(normal());
    const visits = weekend ? 1 : normal() > 0 ? 3 : 2;
    for (let visit = 0; visit < visits; visit++) {
      const change = temperature + (weekend ? 0.003 : 0.001) - 0.0018 * wind + 0.0045 * normal();
      const snrDb = TYPICAL_SNR_DB + 2.2 * wind + 1.6 * normal();
      const time = december(day, 9.4 + visit * 3.1 + Math.abs(normal()) * 1.1);
      measurements.push({
        id: `${SITE_ID}-${time}`,
        siteId: SITE_ID,
        timestamp: new Date(time).toISOString(),
        peakFreqHz: TYPICAL_HZ * (1 + change),
        peakPower: 2.4e-6 * 10 ** (snrDb / 10),
        snrDb,
        sampleRateHz: 99.8 + 0.25 * normal(),
        durationS: 29.98 + 0.02 * normal(),
      });
    }
  }
  return measurements;
}

/** Simulated readings for the demo, which needs no account. */
export function createDemoData(limit = DEMO_LIMIT): DashboardData {
  const measurements = simulate(seededNormal(SEED));
  const outsideLimit = (reading: Measurement) =>
    Math.abs(reading.peakFreqHz / BASELINE_HZ - 1) > limit;
  const latest = measurements.at(-1);
  const alerts = measurements
    .filter(outsideLimit)
    .reverse()
    .map((reading, index) => ({
      id: index + 1,
      measurementId: reading.id,
      siteId: SITE_ID,
      timestamp: reading.timestamp,
      type: 'frequency_deviation',
      message: `${formatChange(reading.peakFreqHz, BASELINE_HZ)} from baseline (demo limit ±${Number((limit * 100).toFixed(2))}%)`,
    }));
  const site: Site = {
    id: SITE_ID,
    name: 'Nancy Rothwell Building',
    location: 'University of Manchester',
    baselineFreqHz: BASELINE_HZ,
    status: !latest ? 'UNASSESSED' : outsideLimit(latest) ? 'WARNING' : 'OK',
    lastUpdate: measurements.at(-1)?.timestamp ?? null,
  };
  const results = [
    ...measurements.map(({ id, timestamp, peakFreqHz, snrDb }): ProcessingResult => ({
      id,
      siteId: SITE_ID,
      timestamp,
      status: 'complete',
      detail: null,
      peakFreqHz,
      snrDb,
      anomalyScore: null,
      processingTimeMs: 12,
    })),
    ...REJECTED.map(([day, hour, detail]): ProcessingResult => ({
      id: `${SITE_ID}-rejected-${day}`,
      siteId: SITE_ID,
      timestamp: new Date(december(day, hour)).toISOString(),
      status: 'rejected',
      detail,
      peakFreqHz: null,
      snrDb: null,
      anomalyScore: null,
      processingTimeMs: 4,
    })),
  ];
  return {
    sites: [site],
    measurements: { [SITE_ID]: measurements },
    alerts: { [SITE_ID]: alerts },
    results: results.sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    systemStatus: { processingCount: 0, scoringEnabled: false, anomalyThreshold: null },
  };
}
