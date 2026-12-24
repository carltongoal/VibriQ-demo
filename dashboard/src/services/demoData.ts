import { formatChange } from '../format';
import type { DashboardData, Measurement, ProcessingResult, Site } from '../types';

const HOUR_MS = 3_600_000;
const WEEK_MS = 7 * 24 * HOUR_MS;
const SEED = 33;

const SITE_ID = 'nancy-rothwell';
const BASELINE_HZ = 1.492;
const TYPICAL_HZ = 1.489;
const TYPICAL_RATIO_DB = 19;
const DAYS = 31;
/** The demo's alert rule, applied as the backend applies VIBRIQ_FREQUENCY_ALERT_RATIO.
 * 1% is illustrative. */
const ALERT_RATIO = 0.01;

const REJECTED: [day: number, hour: number, detail: string][] = [
  [4, 12.6, 'Recording lasts 9.8 s; at least 16 s is needed'],
  [11, 16.9, 'No frequency stands out from the background vibration'],
  [18, 13.2, 'Recording was interrupted for 0.42 s'],
];

/** A time on a day of December 2025, in UTC so that it is the same for every visitor. */
const december = (day: number, hour: number) => Date.UTC(2025, 11, day) + hour * HOUR_MS;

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
function simulate(normal: () => number): Omit<Measurement, 'sevenDayMeanHz'>[] {
  const measurements: Omit<Measurement, 'sevenDayMeanHz'>[] = [];
  let temperature = 0;
  for (let day = 1; day <= DAYS; day++) {
    temperature = 0.82 * temperature + 0.0036 * normal();
    const weekend = [0, 6].includes(new Date(december(day, 0)).getUTCDay());
    const wind = Math.abs(normal());
    const visits = weekend ? 1 : normal() > 0 ? 3 : 2;
    for (let visit = 0; visit < visits; visit++) {
      const change = temperature + (weekend ? 0.003 : 0.001) - 0.0018 * wind + 0.0045 * normal();
      const peakToBackgroundDb = TYPICAL_RATIO_DB + 2.2 * wind + 1.6 * normal();
      const time = december(day, 9.4 + visit * 3.1 + Math.abs(normal()) * 1.1);
      measurements.push({
        id: `${SITE_ID}-${time}`,
        siteId: SITE_ID,
        timestamp: new Date(time).toISOString(),
        peakFreqHz: TYPICAL_HZ * (1 + change),
        peakDensity: 2.4e-6 * 10 ** (peakToBackgroundDb / 10),
        peakToBackgroundDb,
        sampleRateHz: 99.8 + 0.25 * normal(),
        durationS: 29.98 + 0.02 * normal(),
      });
    }
  }
  return measurements;
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Simulated readings, not measurements of the building, for the demo that needs no account. */
export function createDemoData(): DashboardData {
  const simulated = simulate(seededNormal(SEED));
  // The backend does this in the database, for live data.
  const weekBefore = (end: number) =>
    simulated.filter(({ timestamp }) => {
      const time = Date.parse(timestamp);
      return time >= end - WEEK_MS && time <= end;
    });
  const measurements = simulated.map((measurement) => ({
    ...measurement,
    sevenDayMeanHz: mean(
      weekBefore(Date.parse(measurement.timestamp)).map(({ peakFreqHz }) => peakFreqHz),
    ),
  }));
  const latest = measurements.at(-1);
  if (!latest) throw new Error('The demo has no readings');
  const lastWeek = weekBefore(Date.parse(latest.timestamp));
  const outsideLimit = (reading: Measurement) =>
    Math.abs(reading.peakFreqHz / BASELINE_HZ - 1) > ALERT_RATIO;
  const alerts = measurements
    .filter(outsideLimit)
    .reverse()
    .map((reading, index) => ({
      id: index + 1,
      measurementId: reading.id,
      siteId: SITE_ID,
      timestamp: reading.timestamp,
      type: 'frequency_deviation',
      message: `${formatChange(reading.peakFreqHz, BASELINE_HZ)} from baseline (demo limit ±1%)`,
    }));
  const site: Site = {
    id: SITE_ID,
    name: 'Nancy Rothwell Building',
    location: 'University of Manchester',
    baselineFreqHz: BASELINE_HZ,
    status: outsideLimit(latest) ? 'WARNING' : 'OK',
    lastUpdate: latest.timestamp,
  };
  const results = [
    ...measurements.map(({ id, timestamp, peakFreqHz, peakToBackgroundDb }): ProcessingResult => ({
      id,
      siteId: SITE_ID,
      timestamp,
      status: 'complete',
      detail: null,
      peakFreqHz,
      peakToBackgroundDb,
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
      peakToBackgroundDb: null,
      anomalyScore: null,
      processingTimeMs: 4,
    })),
  ];
  return {
    generatedAt: latest.timestamp,
    sites: [site],
    summaries: {
      [SITE_ID]: {
        measurementCount: measurements.length,
        firstMeasurementAt: measurements[0]?.timestamp ?? null,
        weekCount: lastWeek.length,
        weekMeanFreqHz: latest.sevenDayMeanHz,
        weekMeanPeakToBackgroundDb: mean(lastWeek.map((m) => m.peakToBackgroundDb)),
      },
    },
    measurements: { [SITE_ID]: measurements },
    alerts: { [SITE_ID]: alerts },
    results: results.sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    systemStatus: { processingCount: 0, scoringEnabled: false, anomalyThreshold: null },
  };
}
