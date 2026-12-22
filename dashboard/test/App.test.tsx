import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import App from '../src/App';
import type { DashboardResponse, ProcessingResult, TripData } from '../src/types';

const dashboard: DashboardResponse = {
  bridges: [
    {
      id: 'test-bridge',
      name: 'Test Rig',
      location: 'Synthetic data',
      baselineFreqHz: 3.5,
      status: 'UNASSESSED',
      lastUpdate: null,
    },
  ],
  trips: { 'test-bridge': [] },
  alerts: { 'test-bridge': [] },
  systemStatus: { processingCount: 0, scoringEnabled: false, anomalyThreshold: null },
};

const rejected: ProcessingResult = {
  id: 'r1',
  bridgeId: 'test-bridge',
  timestamp: '2026-12-22T10:00:00Z',
  status: 'rejected',
  detail: 'Recording lasts 10.0 s; at least 16 s is needed',
  peakFreqHz: null,
  snrDb: null,
  anomalyScore: null,
  processingTimeMs: 3,
};

const fetchMock = vi.fn<typeof fetch>();

function respond(results: ProcessingResult[], response = dashboard) {
  fetchMock.mockImplementation((url) =>
    Promise.resolve(Response.json(url === '/api/dashboard' ? response : results)),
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
  const sites = within(screen.getByRole('navigation', { name: 'Sites' }));
  fireEvent.click(await vi.waitFor(() => sites.getByRole('button', { name })));
};

test('shows backend data, including why a recording was rejected', async () => {
  respond([rejected]);
  render(<App />);
  expect(screen.getByText(/Loading data/)).toBeTruthy();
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

test('an unavailable backend shows an error and never sample data', async () => {
  fetchMock.mockImplementation(() => Promise.resolve(new Response(null, { status: 502 })));
  render(<App />);
  expect((await screen.findByRole('alert')).textContent).toContain('502');
  expect(screen.getByText('Disconnected')).toBeTruthy();
  expect(screen.queryByText(/Aldermoor House/)).toBeNull();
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

test('sample data is shown only on request and is labelled', async () => {
  respond([]);
  render(<App />);
  await screen.findByText('Connected');
  fireEvent.click(screen.getByRole('button', { name: 'View sample data' }));
  expect(screen.getByRole('status').textContent).toContain('invented');
  expect(screen.getAllByRole('button', { name: /Aldermoor House/ }).length).toBeGreaterThan(0);
  expect(screen.queryByText('Connected')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Return to live data' }));
  expect(screen.queryAllByText(/Aldermoor House/)).toHaveLength(0);
});

const HOUR_MS = 3_600_000;
const start = Date.parse('2026-12-01T09:00:00Z');

/** A phone's true sampling rate puts readings slightly off the nominal frequency steps. */
const reading = (day: number, peakFreqHz: number): TripData => ({
  id: `t${day}`,
  bridgeId: 'test-bridge',
  timestamp: new Date(start + day * 24 * HOUR_MS).toISOString(),
  peakFreqHz,
  peakPower: 0.0003,
  snrDb: 18,
  sampleRateHz: 99.5,
  durationS: 30,
});

const complete = (trip: TripData, anomalyScore: number | null = null): ProcessingResult => ({
  ...trip,
  status: 'complete',
  detail: null,
  anomalyScore,
  processingTimeMs: 12,
});

const alertDay = 5;
const readings = Array.from({ length: 40 }, (_, day) => reading(day, day === alertDay ? 3 : 3.497));

const measured = (trips: TripData[]): DashboardResponse => ({
  ...dashboard,
  trips: { 'test-bridge': trips },
  alerts: {
    'test-bridge': [
      {
        id: 1,
        bridgeId: 'test-bridge',
        timestamp: trips[alertDay]?.timestamp ?? '',
        type: 'frequency_deviation',
        message: 'Peak frequency is -14.3% from the baseline',
      },
    ],
  },
});

async function openMeasuredSite(results = readings.map((trip) => complete(trip)).reverse()) {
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

  const scored = await openMeasuredSite(readings.map((trip) => complete(trip, 0.42)).reverse());
  expect(scored.textContent).toContain('Anomaly score');
  expect(shownRecording()).toContain('0.420');
});
