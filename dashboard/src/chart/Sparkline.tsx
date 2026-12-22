import type { Measurement } from '../types';
import { timeOf } from './scales';
import { useWidth } from './useWidth';

/** The smallest range shown, in the units plotted, so that steady values look steady. */
const MIN_REACH = { peakFreqHz: 0.02, peakToBackgroundDb: 5 };

interface SparklineProps {
  measurements: Measurement[];
  field: 'peakFreqHz' | 'peakToBackgroundDb';
  height: number;
  baseline?: number | null;
  alertIds?: Set<string>;
}

/** Unlabelled dots for shape only. The values are always given beside it. */
export function Sparkline({ measurements, field, height, baseline, alertIds }: SparklineProps) {
  const [ref, width] = useWidth();
  const values = measurements.map((measurement) => measurement[field]);
  const centre = baseline ?? (Math.min(...values) + Math.max(...values)) / 2;
  const reach = Math.max(...values.map((v) => Math.abs(v - centre)), MIN_REACH[field]) * 1.05;
  const times = measurements.map(timeOf);
  const start = Math.min(...times);
  const span = Math.max(Math.max(...times) - start, 1);

  return (
    <div ref={ref} className="sparkline" style={{ height }} aria-hidden="true">
      {width > 0 && measurements.length > 0 && (
        <svg width={width} height={height}>
          {baseline != null && (
            <line className="sparkline-baseline" x2={width} y1={height / 2} y2={height / 2} />
          )}
          {measurements.map((measurement) => {
            const alert = alertIds?.has(measurement.id) ?? false;
            return (
              <circle
                key={measurement.id}
                className={alert ? 'mark mark-alert' : 'mark'}
                cx={4 + ((timeOf(measurement) - start) / span) * (width - 8)}
                cy={height / 2 - ((measurement[field] - centre) / reach) * (height / 2 - 3)}
                r={alert ? 2.4 : 1.7}
              />
            );
          })}
        </svg>
      )}
    </div>
  );
}
