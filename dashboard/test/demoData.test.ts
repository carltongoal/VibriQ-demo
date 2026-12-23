import { expect, test } from 'vitest';
import { summarise, weeklyMean } from '../src/chart/scales';
import { createDemoData } from '../src/services/demoData';

const data = createDemoData();
const [site] = data.sites;
const measurements = data.measurements['nancy-rothwell'] ?? [];

test('demo frequencies vary within 3% of the baseline', () => {
  const summary = summarise(measurements);
  const baseline = site?.baselineFreqHz ?? NaN;
  expect((summary?.deviation ?? 0) / baseline).toBeGreaterThan(0.005);
  expect((summary?.high ?? NaN) / baseline).toBeLessThan(1.03);
  expect((summary?.low ?? NaN) / baseline).toBeGreaterThan(0.97);
});

test('demo recordings are from December 2025, in order, within the limits of the API', () => {
  expect(measurements.length).toBeLessThanOrEqual(100);
  const times = measurements.map((measurement) => Date.parse(measurement.timestamp));
  expect(times).toEqual(times.toSorted((a, b) => a - b));
  for (const result of data.results) {
    const recorded = new Date(result.timestamp);
    expect([recorded.getFullYear(), recorded.getMonth()]).toEqual([2025, 11]);
  }
  expect(createDemoData()).toEqual(data);
});

test('demo flags only readings outside the illustrative 1% rule', () => {
  const baseline = site?.baselineFreqHz ?? NaN;
  const flagged = measurements.filter((m) => Math.abs(m.peakFreqHz / baseline - 1) > 0.01);
  expect(flagged.length).toBeGreaterThan(0);
  expect(data.alerts['nancy-rothwell']?.map((a) => a.measurementId)).toEqual(
    flagged.map((m) => m.id).reverse(),
  );
  expect(site?.status).toBe(flagged.at(-1) === measurements.at(-1) ? 'WARNING' : 'OK');
  expect(data.systemStatus.scoringEnabled).toBe(false);
});

test('the chart uses the full weekly mean supplied by the server', () => {
  const latest = measurements.at(-1);
  if (!latest) throw new Error('Missing demo measurement');
  expect(weeklyMean([latest], { ...latest, sevenDayMeanHz: 1.52 })).toBe(1.52);
});
