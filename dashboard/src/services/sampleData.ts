import type { Structure } from '../components/SampleDrawing';
import type { Alert, Bridge, DashboardData, ProcessingResult, TripData } from '../types';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const BIN_HZ = 0.125;
/** Matches a backend configured to alert on changes of more than 9%. */
const ALERT_RATIO = 0.09;

export const SAMPLE_DRAWINGS: Record<string, Structure> = {
  'aldermoor-house': 'tower',
  'kestrel-footbridge': 'footbridge',
  'northgate-pavilion': 'pavilion',
  'tannery-wharf': 'warehouse',
};

interface SampleSite {
  id: string;
  name: string;
  baseline: number | null;
  centreHz: number;
  snrDb: number;
  /** One character a day, oldest first: steps from the centre frequency, or no recording. */
  days: string;
  rejected: [daysAgo: number, detail: string][];
}

const STEPS: Record<string, number> = { '0': 0, '+': 1, '-': -1, '=': -2 };

const NO_PEAK = 'No frequency stands out from the background vibration';

const SITES: SampleSite[] = [
  {
    id: 'aldermoor-house',
    name: 'Aldermoor House',
    baseline: 1.5,
    centreHz: 1.5,
    snrDb: 20.5,
    days: '000+00-000+0000-00+000-00.....-0-=-==-0-000+00-0000+000-000+00-0000+0000',
    rejected: [
      [6, 'Recording was interrupted for 0.42 s'],
      [23, NO_PEAK],
      [45, 'Recording lasts 9.8 s; at least 16 s is needed'],
    ],
  },
  {
    id: 'kestrel-footbridge',
    name: 'Kestrel Footbridge',
    baseline: 2.5,
    centreHz: 2.5,
    snrDb: 17.5,
    days: '00+0.00-0.0+00.-0-.--0-.-==',
    rejected: [[3, 'Sampling rate changed by 6.1% during the recording']],
  },
  {
    id: 'northgate-pavilion',
    name: 'Northgate Pavilion',
    baseline: 3.75,
    centreHz: 3.75,
    snrDb: 0,
    days: '',
    rejected: [[2, NO_PEAK]],
  },
  {
    id: 'tannery-wharf',
    name: 'Tannery Wharf',
    baseline: null,
    centreHz: 4.25,
    snrDb: 15.5,
    days: '0+0-00+.00-0+00',
    rejected: [],
  },
];

/** A small seeded generator, so that the sample looks the same on every visit. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return state / 2 ** 32;
  };
}

function createTrips(site: SampleSite, end: number, random: () => number): TripData[] {
  return Array.from(site.days).flatMap((day, i) => {
    const [time, power, rate, duration] = [random(), random(), random(), random()];
    const step = STEPS[day];
    if (step === undefined) return [];
    const daysAgo = site.days.length - 1 - i;
    return {
      id: `${site.id}-${i}`,
      bridgeId: site.id,
      timestamp: new Date(end - daysAgo * DAY_MS - time * 5 * HOUR_MS).toISOString(),
      peakFreqHz: site.centreHz + step * BIN_HZ,
      peakPower: 0.0002 + 0.0003 * power,
      snrDb: site.snrDb + (power - 0.5) * 8,
      sampleRateHz: 99.4 + rate * 1.2,
      durationS: 29.9 + duration * 0.15,
    };
  });
}

/** Invented data for viewing the interface without a backend. */
export function createSampleData(now = Date.now()): DashboardData {
  const data: DashboardData = {
    bridges: [],
    trips: {},
    alerts: {},
    results: [],
    systemStatus: { processingCount: 0, scoringEnabled: false, anomalyThreshold: null },
  };

  SITES.forEach((site, index) => {
    const { id: bridgeId, baseline } = site;
    const trips = createTrips(site, now, seededRandom(11 + index * 18));
    const alerts = trips.flatMap((trip, i): Alert[] => {
      const change = baseline === null ? 0 : trip.peakFreqHz / baseline - 1;
      if (Math.abs(change) <= ALERT_RATIO) return [];
      const percent = `${change > 0 ? '+' : ''}${(change * 100).toFixed(1)}%`;
      return [
        {
          id: index * 1000 + i,
          bridgeId,
          timestamp: trip.timestamp,
          type: 'frequency_deviation',
          message: `Peak frequency is ${percent} from the baseline`,
        },
      ];
    });
    const latest = trips.at(-1);
    let status: Bridge['status'] = 'UNASSESSED';
    if (latest && baseline !== null) {
      status = alerts.at(-1)?.timestamp === latest.timestamp ? 'WARNING' : 'OK';
    }

    data.bridges.push({
      id: bridgeId,
      name: site.name,
      location: 'Fictional site',
      baselineFreqHz: baseline,
      status,
      lastUpdate: latest?.timestamp ?? null,
    });
    data.trips[bridgeId] = trips;
    data.alerts[bridgeId] = alerts.reverse();
    data.results.push(
      ...trips.map(({ id, timestamp, peakFreqHz, snrDb }): ProcessingResult => ({
        id,
        bridgeId,
        timestamp,
        status: 'complete',
        detail: null,
        peakFreqHz,
        snrDb,
        anomalyScore: null,
        processingTimeMs: 12,
      })),
      ...site.rejected.map(([daysAgo, detail]): ProcessingResult => ({
        id: `${bridgeId}-rejected-${daysAgo}`,
        bridgeId,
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
