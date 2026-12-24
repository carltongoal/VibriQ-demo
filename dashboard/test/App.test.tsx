import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import App from '../src/App';
import type {
  DashboardResponse,
  Measurement,
  ProcessingResult,
  Session,
  SiteSummary,
} from '../src/types';

const emptySummary: SiteSummary = {
  measurementCount: 0,
  firstMeasurementAt: null,
  weekCount: 0,
  weekMeanFreqHz: null,
  weekMeanPeakToBackgroundDb: null,
};

const dashboard: DashboardResponse = {
  generatedAt: '2026-12-22T10:00:00Z',
  summaries: { 'test-rig': emptySummary },
  sites: [
    {
      id: 'test-rig',
      name: 'Test Rig',
      location: 'Synthetic data',
      baselineFreqHz: 3.5,
      status: 'UNASSESSED',
      lastUpdate: null,
    },
  ],
  measurements: { 'test-rig': [] },
  alerts: { 'test-rig': [] },
  systemStatus: { processingCount: 0, scoringEnabled: false, anomalyThreshold: null },
};

const rejected: ProcessingResult = {
  id: 'r1',
  siteId: 'test-rig',
  timestamp: '2026-12-22T10:00:00Z',
  status: 'rejected',
  detail: 'Recording lasts 10.0 s; at least 16 s is needed',
  peakFreqHz: null,
  peakToBackgroundDb: null,
  anomalyScore: null,
  processingTimeMs: 3,
};

const fetchMock = vi.fn<typeof fetch>();

const session: Session = {
  user: { id: 'u1', email: 'operator@example.com' },
  csrfToken: 'csrf-token',
  expiresAt: '2026-12-23T10:00:00Z',
};

function respond(results: ProcessingResult[], response = dashboard) {
  const bodies: Record<string, unknown> = {
    '/api/auth/session': session,
    '/api/dashboard': response,
    '/api/results': results,
  };
  fetchMock.mockImplementation((url) => Promise.resolve(Response.json(bodies[url as string])));
}

/** Signed in, but the backend cannot answer the data requests. */
function respondWithFailure() {
  fetchMock.mockImplementation((url) =>
    Promise.resolve(
      url === '/api/auth/session' ? Response.json(session) : new Response(null, { status: 502 }),
    ),
  );
}

/** jsdom does no layout, so the chart is given a width to draw in. */
class FixedResizeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('ResizeObserver', FixedResizeObserver);
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('matchMedia', () => ({ matches: true })); // reduced motion: no animation frames
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const openSite = async (name: RegExp) => {
  const sites = await vi.waitFor(() => screen.getByRole('navigation', { name: 'Sites' }));
  fireEvent.click(await vi.waitFor(() => within(sites).getByRole('button', { name })));
};

test('shows backend data, including why a recording was rejected', async () => {
  respond([rejected]);
  render(<App />);
  expect(await screen.findByText(/Loading data/)).toBeTruthy();
  expect(await screen.findByText('Connected')).toBeTruthy();
  expect(screen.getByText(rejected.detail ?? '')).toBeTruthy();
});

test('a site without measurements shows no values', async () => {
  respond([]);
  render(<App />);
  await openSite(/Test Rig/);
  expect(screen.getByText('No measurements yet')).toBeTruthy();
  expect(screen.queryByRole('slider')).toBeNull();
  expect(screen.getByText('Latest peak').parentElement?.textContent).toContain('—');
});

test('an unavailable backend shows an error and never the demo', async () => {
  respondWithFailure();
  render(<App />);
  expect((await screen.findByRole('alert')).textContent).toContain('502');
  expect(screen.getByText('Disconnected')).toBeTruthy();
  expect(screen.queryByText(/Northbank Engineering Centre/)).toBeNull();
});

test('a later failure keeps the last data and marks it as such', async () => {
  vi.useFakeTimers();
  respond([rejected]);
  render(<App />);
  await vi.waitFor(() => screen.getByText('Connected'));

  fetchMock.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')));
  await vi.advanceTimersByTimeAsync(5000);
  await vi.waitFor(() => screen.getByRole('alert'));
  expect(screen.getByRole('alert').textContent).toContain('last data received');
  expect(screen.getByText(rejected.detail ?? '')).toBeTruthy();
});

test('the demo opens only on request and is kept apart from live data', async () => {
  respond([]);
  render(<App />);
  await screen.findByText('Connected');
  fireEvent.click(screen.getByRole('button', { name: 'View demo' }));
  expect(screen.getByRole('heading', { name: 'Northbank Engineering Centre' })).toBeTruthy();
  expect(screen.getByText('Demo: simulated data')).toBeTruthy();
  expect(screen.queryByText('Connected')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Exit demo' }));
  expect(screen.queryAllByText('Northbank Engineering Centre')).toHaveLength(0);
});

const HOUR_MS = 3_600_000;
const start = Date.parse('2026-12-01T09:00:00Z');

/** A phone's true sampling rate puts readings slightly off the nominal frequency steps. */
const reading = (day: number, peakFreqHz: number): Measurement => ({
  id: `t${day}`,
  siteId: 'test-rig',
  timestamp: new Date(start + day * 24 * HOUR_MS).toISOString(),
  peakFreqHz,
  peakDensity: 0.0003,
  peakToBackgroundDb: 18,
  sampleRateHz: 99.5,
  durationS: 30,
  sevenDayMeanHz: peakFreqHz,
});

const complete = (
  measurement: Measurement,
  anomalyScore: number | null = null,
): ProcessingResult => ({
  ...measurement,
  status: 'complete',
  detail: null,
  anomalyScore,
  processingTimeMs: 12,
});

const alertDay = 5;
const readings = Array.from({ length: 40 }, (_, day) => reading(day, day === alertDay ? 3 : 3.497));

const measured = (measurements: Measurement[]): DashboardResponse => ({
  ...dashboard,
  summaries: {
    'test-rig': {
      measurementCount: measurements.length,
      firstMeasurementAt: measurements[0]?.timestamp ?? null,
      weekCount: 7,
      weekMeanFreqHz: 3.497,
      weekMeanPeakToBackgroundDb: 18,
    },
  },
  measurements: { 'test-rig': measurements },
  alerts: {
    'test-rig': [
      {
        id: 1,
        measurementId: `t${alertDay}`,
        siteId: 'test-rig',
        timestamp: measurements[alertDay]?.timestamp ?? '',
        type: 'frequency_deviation',
        message: 'Peak frequency is -14.3% from the baseline',
      },
    ],
  },
});

async function openMeasuredSite(
  results = readings.map((measurement) => complete(measurement)).reverse(),
) {
  respond(results, measured(readings));
  render(<App />);
  await openSite(/Test Rig/);
  return screen.getByRole('slider');
}

const shownRecording = () =>
  screen.getByRole('region', { name: /(Latest|Selected) recording/ }).textContent;

test('the arrow keys step through readings and update the details', async () => {
  const chart = await openMeasuredSite();
  expect(chart.getAttribute('aria-valuenow')).toBe('40');
  expect(chart.getAttribute('aria-valuetext')).toContain('−0.003 Hz (−0.1%)');

  fireEvent.keyDown(chart, { key: 'Home' });
  expect(chart.getAttribute('aria-valuenow')).toBe('1');
  fireEvent.keyDown(chart, { key: 'ArrowRight' });
  expect(chart.getAttribute('aria-valuenow')).toBe('2');
  expect(screen.getByRole('heading', { name: /Selected recording/ })).toBeTruthy();

  fireEvent.keyDown(chart, { key: 'Escape' });
  expect(screen.getByRole('heading', { name: 'Latest recording' })).toBeTruthy();
});

test('choosing an alert selects the reading that triggered it', async () => {
  const chart = await openMeasuredSite();
  fireEvent.click(screen.getByRole('button', { name: /Frequency deviation/ }));
  expect(chart.getAttribute('aria-valuenow')).toBe(String(alertDay + 1));
  expect(shownRecording()).toContain('3.000 Hz');
});

test('a chosen date range survives polling and follows new readings', async () => {
  vi.useFakeTimers();
  respond([], measured(readings));
  render(<App />);
  await vi.waitFor(() => screen.getByText('Connected'));
  await openSite(/Test Rig/);
  const fortnight = screen.getByRole('button', { name: '14 days' });
  fireEvent.click(fortnight);
  const marks = () => screen.getByRole('slider').querySelector('.counts')?.textContent;
  expect(marks()).toBe('Readings shown14');

  respond([], measured([...readings, reading(40, 3.75)]));
  await vi.advanceTimersByTimeAsync(5000);
  await vi.waitFor(() => {
    expect(marks()).toBe('Readings shown131');
  });
  expect(fortnight.getAttribute('aria-pressed')).toBe('true');
});

test('scores are charted only when the backend provides them', async () => {
  const chart = await openMeasuredSite();
  expect(chart.textContent).not.toContain('Anomaly score');
  expect(shownRecording()).toContain('Unscored');
  cleanup();

  const scored = await openMeasuredSite(
    readings.map((measurement) => complete(measurement, 0.42)).reverse(),
  );
  expect(scored.textContent).toContain('Anomaly score');
  expect(shownRecording()).toContain('0.420');
});

test('statistics describe the readings in view', async () => {
  await openMeasuredSite();
  const statistics = () => screen.getByRole('region', { name: /Statistics/ }).textContent;
  expect(statistics()).toContain('40 readings shown');
  expect(statistics()).toContain('Lowest3.000 Hz (−14.3%)');
  fireEvent.click(screen.getByRole('button', { name: '14 days' }));
  expect(statistics()).toContain('14 readings shown');
  expect(statistics()).toContain('Lowest3.497 Hz (−0.1%)');
});

const metric = (label: string) =>
  screen.getByText(label, { selector: 'dt' }).parentElement?.textContent;

test('weekly and total figures come from the backend, not from the readings listed', async () => {
  const response = measured(readings);
  response.summaries['test-rig'] = {
    measurementCount: 5120,
    firstMeasurementAt: '2026-05-02T09:00:00Z',
    weekCount: 168,
    weekMeanFreqHz: 3.6,
    weekMeanPeakToBackgroundDb: 15.5,
  };
  respond([], response);
  render(<App />);
  await openSite(/Test Rig/);
  expect(metric('7-day mean')).toContain('3.600 Hz');
  expect(metric('7-day peak/background')).toContain('15.5 dB');
  expect(metric('Readings')).toContain('5120Since 2 May');
  expect(screen.getByRole('button', { name: 'Latest 40' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'All' })).toBeNull();
});

test('a site with no reading this week shows no weekly mean', async () => {
  const response = measured(readings);
  response.summaries['test-rig'] = { ...emptySummary, measurementCount: 40 };
  respond([], response);
  render(<App />);
  await openSite(/Test Rig/);
  expect(metric('7-day mean')).toContain('No readings in the last 7 days');
  expect(metric('Latest peak')).toContain('3.497 Hz');
});
