import type { Alert, DashboardData, Measurement, ProcessingResult, Site } from '../types';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const SEED = 33;
/** Matches a backend configured to alert on changes of more than 3%. */
const ALERT_RATIO = 0.03;

interface SampleSite {
  id: string;
  name: string;
  location: string;
  baseline: number | null;
  centreHz: number;
  snrDb: number;
  days: number;
  /** Change over the most recent week, as a fraction of the frequency. */
  recentShift: number;
  rejected: [daysAgo: number, detail: string][];
}

const NO_PEAK = 'No frequency stands out from the background vibration';

const SITES: SampleSite[] = [
  {
    id: 'nancy-rothwell',
    name: 'Nancy Rothwell Building',
    location: 'University of Manchester',
    baseline: 1.5,
    centreHz: 1.5,
    snrDb: 19,
    days: 76,
    recentShift: 0,
    rejected: [
      [5, 'Recording was interrupted for 0.42 s'],
      [19, NO_PEAK],
      [20, NO_PEAK],
      [44, 'Recording lasts 9.8 s; at least 16 s is needed'],
    ],
  },
  {
    id: 'kestrel-footbridge',
    name: 'Kestrel Footbridge',
    location: 'Fictional site',
    baseline: 2.5,
    centreHz: 2.5,
    snrDb: 17.5,
    days: 34,
    recentShift: -0.03,
    rejected: [[3, 'Sampling rate changed by 6.1% during the recording']],
  },
  {
    id: 'northgate-pavilion',
    name: 'Northgate Pavilion',
    location: 'Fictional site',
    baseline: 3.75,
    centreHz: 3.75,
    snrDb: 0,
    days: 0,
    recentShift: 0,
    rejected: [[2, NO_PEAK]],
  },
  {
    id: 'tannery-wharf',
    name: 'Tannery Wharf',
    location: 'Fictional site',
    baseline: null,
    centreHz: 4.23,
    snrDb: 15.5,
    days: 18,
    recentShift: 0,
    rejected: [],
  },
];

/** Seeded normal values, so that reloading the page shows the same sample. Limited to ±2.2. */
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
function simulate(site: SampleSite, end: number, normal: () => number): Measurement[] {
  const measurements: Measurement[] = [];
  let temperature = 0;
  for (let daysAgo = site.days - 1; daysAgo >= 0; daysAgo--) {
    temperature = 0.82 * temperature + 0.0036 * normal();
    const midnight = new Date(end - daysAgo * DAY_MS).setHours(0, 0, 0, 0);
    const weekend = [0, 6].includes(new Date(midnight).getDay());
    const wind = Math.abs(normal());
    const visits = weekend ? (normal() > 0.7 ? 1 : 0) : normal() > 0.35 ? 2 : 1;
    for (let visit = 0; visit < visits; visit++) {
      const time = midnight + (9.4 + visit * 4.8 + Math.abs(normal()) * 1.3) * HOUR_MS;
      if (time > end) continue;
      const change =
        temperature +
        (weekend ? 0.003 : 0.001) -
        0.0018 * wind +
        0.0045 * normal() +
        (daysAgo < 7 ? site.recentShift : 0);
      const snrDb = site.snrDb + 2.2 * wind + 1.6 * normal();
      measurements.push({
        id: `${site.id}-${time}`,
        siteId: site.id,
        timestamp: new Date(time).toISOString(),
        peakFreqHz: site.centreHz * (1 + change),
        peakPower: 2.4e-6 * 10 ** (snrDb / 10),
        snrDb,
        sampleRateHz: 99.8 + 0.25 * normal(),
        durationS: 29.98 + 0.02 * normal(),
      });
    }
  }
  return measurements;
}

/** Simulated data for viewing the interface without an account. */
export function createSampleData(now = Date.now()): DashboardData {
  const data: DashboardData = {
    sites: [],
    measurements: {},
    alerts: {},
    results: [],
    systemStatus: { processingCount: 0, scoringEnabled: false, anomalyThreshold: null },
  };

  SITES.forEach((site, index) => {
    const { id: siteId, name, location, baseline } = site;
    const measurements = simulate(site, now, seededNormal(SEED + index));
    const alerts = measurements.flatMap((measurement, i): Alert[] => {
      const change = baseline === null ? 0 : measurement.peakFreqHz / baseline - 1;
      if (Math.abs(change) <= ALERT_RATIO) return [];
      const percent = `${change > 0 ? '+' : ''}${(change * 100).toFixed(1)}%`;
      return [
        {
          id: index * 1000 + i,
          measurementId: measurement.id,
          siteId,
          timestamp: measurement.timestamp,
          type: 'frequency_deviation',
          message: `Peak frequency is ${percent} from the baseline`,
        },
      ];
    });
    const latest = measurements.at(-1);
    let status: Site['status'] = 'UNASSESSED';
    if (latest && baseline !== null) {
      status = alerts.at(-1)?.measurementId === latest.id ? 'WARNING' : 'OK';
    }

    data.sites.push({
      id: siteId,
      name,
      location,
      baselineFreqHz: baseline,
      status,
      lastUpdate: latest?.timestamp ?? null,
    });
    data.measurements[siteId] = measurements;
    data.alerts[siteId] = alerts.reverse();
    data.results.push(
      ...measurements.map(({ id, timestamp, peakFreqHz, snrDb }): ProcessingResult => ({
        id,
        siteId,
        timestamp,
        status: 'complete',
        detail: null,
        peakFreqHz,
        snrDb,
        anomalyScore: null,
        processingTimeMs: 12,
      })),
      ...site.rejected.map(([daysAgo, detail]): ProcessingResult => ({
        id: `${siteId}-rejected-${daysAgo}`,
        siteId,
        timestamp: new Date(now - daysAgo * DAY_MS - 6 * HOUR_MS).toISOString(),
        status: 'rejected',
        detail,
        peakFreqHz: null,
        snrDb: null,
        anomalyScore: null,
        processingTimeMs: 4,
      })),
    );
  });

  data.results.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  return data;
}
