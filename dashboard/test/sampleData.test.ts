import { expect, test } from 'vitest';
import { summarise } from '../src/chart/scales';
import { createSampleData } from '../src/services/sampleData';

const data = createSampleData(Date.parse('2026-12-22T17:00:00Z'));

test('sample frequencies vary by a few per cent around the baseline', () => {
  for (const site of data.sites) {
    const measurements = data.measurements[site.id] ?? [];
    const summary = summarise(measurements);
    if (!summary || site.baselineFreqHz === null) continue;
    expect(summary.deviation / summary.mean).toBeGreaterThan(0.005);
    expect(summary.deviation / summary.mean).toBeLessThan(0.02);
    expect(summary.high / site.baselineFreqHz).toBeLessThan(1.06);
    expect(summary.low / site.baselineFreqHz).toBeGreaterThan(0.94);
  }
});

test('sample data stays within the limits of the API and is the same after a reload', () => {
  for (const measurements of Object.values(data.measurements)) {
    expect(measurements.length).toBeLessThanOrEqual(100);
  }
  expect(createSampleData(Date.parse('2026-12-22T17:00:00Z'))).toEqual(data);
});

test('one site shows the page before any reading has been accepted', () => {
  expect(data.measurements['northgate-pavilion']).toEqual([]);
});

test('on any date, the main site stays within 3% and the footbridge shows alerts', () => {
  for (let day = 0; day < 31; day++) {
    const sample = createSampleData(Date.parse('2026-12-22T17:00:00Z') + day * 86_400_000);
    expect(sample.alerts['nancy-rothwell']).toEqual([]);
    expect(sample.alerts['kestrel-footbridge']?.length).toBeGreaterThan(0);
  }
});
