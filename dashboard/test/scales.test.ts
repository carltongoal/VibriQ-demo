import { expect, test } from 'vitest';
import {
  continuousRuns,
  countByBand,
  DAY,
  frequencyScale,
  HOUR,
  meanSince,
  niceMax,
  summarise,
  timeTicks,
} from '../src/chart/scales';
import type { Measurement } from '../src/types';

const measurement = (peakFreqHz: number, time = 0): Measurement => ({
  id: String(time),
  siteId: 'b',
  timestamp: new Date(time).toISOString(),
  peakFreqHz,
  peakPower: 1,
  snrDb: 20,
  sampleRateHz: 100,
  durationS: 30,
});

test.each([
  { values: [1.5], baseline: null },
  { values: [1.25, 1.497, 1.625], baseline: 1.5 },
  { values: [0.76, 24.9], baseline: 5 },
  { values: [0.8], baseline: 0.75 },
])('the frequency axis covers $values and a baseline of $baseline', ({ values, baseline }) => {
  const scale = frequencyScale(
    values.map((hz) => measurement(hz)),
    baseline,
  );
  for (const hz of [...values, ...(baseline === null ? [] : [baseline])]) {
    expect(scale.position(hz)).toBeGreaterThan(0);
    expect(scale.position(hz)).toBeLessThan(1);
  }
  expect(scale.ticks.length).toBeGreaterThanOrEqual(5);
  expect(scale.ticks.length).toBeLessThanOrEqual(10);
  expect(Math.min(...scale.ticks)).toBeGreaterThanOrEqual(0);
});

test('readings just off a gridline are counted with it', () => {
  const counts = countByBand([measurement(1.497), measurement(1.503), measurement(1.63)], 0.125);
  expect([...counts]).toEqual([
    [1.5, 2],
    [1.625, 1],
  ]);
});

test('time ticks suit both an hour and a year of readings', () => {
  const start = new Date(2026, 9, 1, 9).getTime();
  for (const span of [HOUR, DAY, 10 * DAY, 400 * DAY]) {
    const { ticks } = timeTicks([start, start + span], 800);
    expect(ticks.length).toBeGreaterThanOrEqual(3);
    expect(ticks.length).toBeLessThanOrEqual(12);
    for (const tick of ticks) {
      expect(tick).toBeGreaterThanOrEqual(start);
      expect(tick).toBeLessThanOrEqual(start + span);
    }
  }
});

test('the line breaks where no reading arrived for more than three days', () => {
  const runs = continuousRuns([0, 1, 4, 8].map((day) => measurement(1, day * DAY)));
  expect(runs.map((run) => run.length)).toEqual([3, 1]);
});

test('scale limits are round and never below the data', () => {
  expect(niceMax([24.6])).toBe(30);
  expect(niceMax([0.042])).toBeCloseTo(0.05);
  expect(niceMax([0])).toBe(1);
});

test('statistics use the sample standard deviation and need two readings', () => {
  expect(summarise([measurement(1.5)])).toBeNull();
  const summary = summarise([measurement(1), measurement(2), measurement(3)]);
  expect(summary).toEqual({ mean: 2, deviation: 1, low: 1, high: 3 });
});

test('the weekly mean covers only the readings in its window', () => {
  const measurements = [0, 5, 9].map((day) => measurement(day + 1, day * DAY));
  expect(meanSince(measurements, 2 * DAY, 9 * DAY)).toBe(8);
  expect(meanSince(measurements, 10 * DAY)).toBeNull();
});
