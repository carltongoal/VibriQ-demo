import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import App from '../src/App';
import type { DashboardResponse, ProcessingResult } from '../src/types';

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

function respond(results: ProcessingResult[]) {
  fetchMock.mockImplementation((url) =>
    Promise.resolve(Response.json(url === '/api/dashboard' ? dashboard : results)),
  );
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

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
  fireEvent.click(await screen.findByRole('button', { name: /Test Rig/ }));
  expect(
    (await screen.findAllByText('No measurements yet', {}, { timeout: 10_000 })).length,
  ).toBeGreaterThan(0);
  expect(screen.getByText('Latest Peak').parentElement?.textContent).toContain('—');
});

test('an unavailable backend shows an error and never sample data', async () => {
  fetchMock.mockImplementation(() => Promise.resolve(new Response(null, { status: 502 })));
  render(<App />);
  expect((await screen.findByRole('alert')).textContent).toContain('502');
  expect(screen.getByText('Disconnected')).toBeTruthy();
  expect(screen.queryByText(/Sample Tower/)).toBeNull();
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
  expect(screen.getByRole('button', { name: /Sample Tower/ })).toBeTruthy();
  expect(screen.queryByText('Connected')).toBeNull();
});
