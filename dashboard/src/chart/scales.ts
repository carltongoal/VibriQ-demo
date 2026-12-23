import type { Measurement } from '../types';

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export type Domain = readonly [start: number, end: number];

export const timeOf = (item: { timestamp: string }) => Date.parse(item.timestamp);

const TIME_STEPS = [
  ...[1, 5, 15, 30].map((n) => n * MINUTE),
  ...[1, 3, 6, 12].map((n) => n * HOUR),
  ...[1, 2, 7, 14, 28, 91, 182, 364].map((n) => n * DAY),
];
const MONDAY = new Date(2024, 0, 1);

/** Ticks on round local times, far enough apart for their labels. Weekly ticks fall on Mondays. */
export function timeTicks([start, end]: Domain, width: number, minGap = 74) {
  const span = end - start;
  const step = TIME_STEPS.find((s) => (s / span) * width >= minGap) ?? TIME_STEPS.at(-1) ?? DAY;
  const ticks: number[] = [];
  const midnight = new Date(start).setHours(0, 0, 0, 0);

  if (step < DAY) {
    const first = midnight + Math.ceil((start - midnight) / step) * step;
    for (let t = first; t <= end; t += step) ticks.push(t);
  } else {
    // Calendar arithmetic keeps ticks at midnight when the clocks change.
    const days = step / DAY;
    const sinceMonday = Math.round((midnight - MONDAY.getTime()) / DAY);
    const tick = new Date(MONDAY);
    tick.setDate(tick.getDate() + Math.floor(sinceMonday / days) * days);
    for (; tick.getTime() <= end; tick.setDate(tick.getDate() + days)) {
      if (tick.getTime() >= start) ticks.push(tick.getTime());
    }
  }
  return { ticks, step };
}

const HZ_STEPS = [0.01, 0.02, 0.05, 0.1, 0.25, 0.5, 1, 2, 5];
const MAX_INTERVALS = 7;

export interface FrequencyScale {
  step: number;
  ticks: number[];
  /** Vertical position of a frequency, from 0 at the bottom to 1 at the top. */
  position: (hz: number) => number;
}

/**
 * Covers every reading and the baseline, so zooming in time never rescales it. The range is at
 * least 0.05 Hz, which keeps the scatter of the measurement from looking like a large change.
 */
export function frequencyScale(
  measurements: Measurement[],
  baseline: number | null,
): FrequencyScale {
  const values = measurements.map((measurement) => measurement.peakFreqHz);
  for (const reading of measurements) {
    if (reading.sevenDayMeanHz != null) values.push(reading.sevenDayMeanHz);
  }
  if (baseline !== null) values.push(baseline);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const step =
    HZ_STEPS.find((s) => (high - low) / s <= MAX_INTERVALS - 2) ?? Math.ceil((high - low) / 5);

  let first = Math.floor(low / step + 0.25) - 1;
  let last = Math.ceil(high / step - 0.25) + 1;
  while (last - first < 5) {
    if (last - high / step <= low / step - first) last += 1;
    else first -= 1;
  }
  first = Math.max(first, 0);

  const bottom = first === 0 ? 0 : (first - 0.5) * step;
  const top = (last + 0.5) * step;
  return {
    step,
    ticks: Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step),
    position: (hz) => (hz - bottom) / (top - bottom),
  };
}

/** Counts readings in bands of equal width. With half a gridline step, some align with the grid. */
export function countByBand(measurements: Measurement[], width: number): Map<number, number> {
  const counts = new Map<number, number>();
  for (const measurement of measurements) {
    const centre = Math.round(measurement.peakFreqHz / width) * width;
    counts.set(centre, (counts.get(centre) ?? 0) + 1);
  }
  return counts;
}

/** A round upper limit for a scale that starts at zero. */
export function niceMax(values: number[]): number {
  const max = Math.max(...values);
  if (!(max > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  return ([1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((n) => n * power >= max) ?? 10) * power;
}

const MAX_GAP = 3 * DAY;

/** Groups consecutive readings, starting a new group where none arrived for three days. */
export function continuousRuns(measurements: Measurement[]): Measurement[][] {
  const runs: Measurement[][] = [];
  let previous = -Infinity;
  for (const measurement of measurements) {
    const time = timeOf(measurement);
    const run = runs.at(-1);
    if (run && time - previous <= MAX_GAP) run.push(measurement);
    else runs.push([measurement]);
    previous = time;
  }
  return runs;
}

export function meanSince(measurements: Measurement[], start: number, end = Infinity) {
  const values = measurements
    .filter((measurement) => timeOf(measurement) >= start && timeOf(measurement) <= end)
    .map((measurement) => measurement.peakFreqHz);
  return values.length > 0 ? values.reduce((sum, hz) => sum + hz, 0) / values.length : null;
}

/** The mean, sample standard deviation and range, or null for fewer than two readings. */
export function summarise(measurements: Measurement[]) {
  const values = measurements.map((measurement) => measurement.peakFreqHz);
  if (values.length < 2) return null;
  const mean = values.reduce((sum, hz) => sum + hz, 0) / values.length;
  const variance = values.reduce((sum, hz) => sum + (hz - mean) ** 2, 0) / (values.length - 1);
  return {
    mean,
    deviation: Math.sqrt(variance),
    low: Math.min(...values),
    high: Math.max(...values),
  };
}

/** The API includes off-screen readings. The offline demo has its entire history locally. */
export function weeklyMean(measurements: Measurement[], reading: Measurement) {
  const end = timeOf(reading);
  return reading.sevenDayMeanHz ?? meanSince(measurements, end - 7 * DAY, end);
}
