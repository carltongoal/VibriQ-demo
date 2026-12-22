import type { Site, SiteStatusName, Measurement } from './types';

const DAY_MS = 86_400_000;

const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const fullFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export const formatDay = (time: number | string) => dayFormat.format(new Date(time));
export const formatTime = (time: number | string) => timeFormat.format(new Date(time));
export const formatShort = (time: number | string) => `${formatDay(time)}, ${formatTime(time)}`;
export const formatFull = (time: number | string) => fullFormat.format(new Date(time));

/** Axis labels show a date, or a time when the ticks are closer together than a day. */
export const formatTick = (time: number, step: number) =>
  step < DAY_MS ? formatTime(time) : formatDay(time);

export const formatHz = (hz: number) => hz.toFixed(3);

export function formatSigned(value: number, digits: number): string {
  const size = Math.abs(value).toFixed(digits);
  if (Number(size) === 0) return size;
  return `${value > 0 ? '+' : '−'}${size}`;
}

/** A frequency relative to the baseline, such as "+1.2%". */
export const formatChange = (hz: number, baseline: number) =>
  `${formatSigned((hz / baseline - 1) * 100, 1)}%`;

export function deviationText(measurement: Measurement, baseline: number | null): string {
  if (baseline === null) return 'No baseline set';
  const hz = measurement.peakFreqHz - baseline;
  if (Number(hz.toFixed(3)) === 0) return 'At baseline';
  return `${formatSigned(hz, 3)} Hz (${formatChange(measurement.peakFreqHz, baseline)})`;
}

/** "frequency_deviation" becomes "Frequency deviation". */
export function alertTitle(type: string): string {
  if (type === 'ml_anomaly') return 'Anomaly score';
  const words = type.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** What each status says about the latest reading. None of them describes a structure's safety. */
export const STATUS: Record<SiteStatusName, { label: string; meaning: string }> = {
  OK: { label: 'OK', meaning: 'Latest reading triggered no alert rule' },
  WARNING: { label: 'Warning', meaning: 'Latest reading triggered an alert rule' },
  UNASSESSED: { label: 'Unassessed', meaning: 'No alert rule has been applied' },
};

export function noAlertsText(site: Site, readings: number): string {
  if (readings === 0) return 'Alerts need at least one reading.';
  const reason =
    site.status === 'UNASSESSED'
      ? 'No alert rule has been applied to the latest reading.'
      : 'No reading has triggered an alert rule.';
  return `${reason} This does not assess the structure’s condition.`;
}
