import type { TripData } from '../types';
import { timeOf } from './scales';
import { useWidth } from './useWidth';

/** The smallest range shown, in the units plotted, so that steady values look steady. */
const MIN_REACH = { peakFreqHz: 0.25, snrDb: 5 };

interface SparklineProps {
  trips: TripData[];
  field: 'peakFreqHz' | 'snrDb';
  height: number;
  baseline?: number | null;
  alertTimes?: Set<string>;
}

/** Unlabelled dots for shape only. The values are always given beside it. */
export function Sparkline({ trips, field, height, baseline, alertTimes }: SparklineProps) {
  const [ref, width] = useWidth();
  const values = trips.map((trip) => trip[field]);
  const centre = baseline ?? (Math.min(...values) + Math.max(...values)) / 2;
  const reach = Math.max(...values.map((v) => Math.abs(v - centre)), MIN_REACH[field]) * 1.05;
  const times = trips.map(timeOf);
  const start = Math.min(...times);
  const span = Math.max(Math.max(...times) - start, 1);

  return (
    <div ref={ref} className="sparkline" style={{ height }} aria-hidden="true">
      {width > 0 && trips.length > 0 && (
        <svg width={width} height={height}>
          {baseline != null && (
            <line className="sparkline-baseline" x2={width} y1={height / 2} y2={height / 2} />
          )}
          {trips.map((trip) => {
            const alert = alertTimes?.has(trip.timestamp) ?? false;
            return (
              <circle
                key={trip.id}
                className={alert ? 'mark mark-alert' : 'mark'}
                cx={4 + ((timeOf(trip) - start) / span) * (width - 8)}
                cy={height / 2 - ((trip[field] - centre) / reach) * (height / 2 - 3)}
                r={alert ? 2.4 : 1.7}
              />
            );
          })}
        </svg>
      )}
    </div>
  );
}
