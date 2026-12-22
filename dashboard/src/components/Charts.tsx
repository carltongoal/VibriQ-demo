import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ProcessingResult, TripData } from '../types';

const axisProps = {
  stroke: '#94a3b8',
  tick: { fontSize: 12, fill: '#64748b' },
  tickLine: false,
  axisLine: false,
} as const;

/** Labels ticks with the date, or with the time when all points fall within a day. */
function tickFormatter(points: { timestamp: string }[]) {
  const times = points.map((point) => Date.parse(point.timestamp));
  const withinDay = Math.max(...times) - Math.min(...times) < 86_400_000;
  const options: Intl.DateTimeFormatOptions = withinDay
    ? { hour: '2-digit', minute: '2-digit' }
    : { month: 'short', day: 'numeric' };
  const format = new Intl.DateTimeFormat('en-GB', options);
  return (timestamp: string) => format.format(new Date(timestamp));
}

const formatTime = (timestamp: unknown) => new Date(String(timestamp)).toLocaleString('en-GB');

function TrendGradient({ id }: { id: string }) {
  return (
    <defs>
      {/* User space units keep the stroke visible when every value is equal. */}
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="600" y2="0">
        <stop offset="0%" stopColor="#8b5cf6" />
        <stop offset="100%" stopColor="#ec4899" />
      </linearGradient>
    </defs>
  );
}

interface FrequencyTrendChartProps {
  data: TripData[];
  baseline: number | null;
}

export function FrequencyTrendChart({ data, baseline }: FrequencyTrendChartProps) {
  const values = data.map((trip) => trip.peakFreqHz);
  if (baseline !== null) values.push(baseline);
  const domain = [
    Math.max(0, Math.floor(Math.min(...values) - 0.5)),
    Math.ceil(Math.max(...values) + 0.5),
  ];

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 30, bottom: 5, left: 10 }}>
          <TrendGradient id="frequency-gradient" />
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis dataKey="timestamp" tickFormatter={tickFormatter(data)} {...axisProps} />
          <YAxis
            domain={domain}
            tickFormatter={(value: number) => value.toFixed(1)}
            unit=" Hz"
            width={64}
            {...axisProps}
          />
          <Tooltip
            labelFormatter={formatTime}
            formatter={(value) => [`${Number(value).toFixed(3)} Hz`, 'Peak frequency']}
          />
          {baseline !== null && (
            <ReferenceLine
              y={baseline}
              stroke="#ef4444"
              strokeWidth={2}
              strokeDasharray="4 4"
              label={{
                value: 'Baseline',
                fill: '#ef4444',
                fontSize: 11,
                position: 'insideBottomRight',
              }}
            />
          )}
          <Line
            type="linear"
            isAnimationActive={false}
            dataKey="peakFreqHz"
            stroke="url(#frequency-gradient)"
            strokeWidth={3}
            dot={{ r: 4, fill: '#8b5cf6', strokeWidth: 2, stroke: '#fff' }}
            activeDot={{ r: 7, fill: '#7c3aed', strokeWidth: 2, stroke: '#fff' }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

interface AnomalyScoreChartProps {
  results: ProcessingResult[];
  threshold: number | null;
}

export function AnomalyScoreChart({ results, threshold }: AnomalyScoreChartProps) {
  const scored = results.filter((result) => result.anomalyScore !== null).reverse();
  if (scored.length === 0) {
    return (
      <p className="text-sm text-slate-500">
        Unscored. The backend has no model configured for these measurements.
      </p>
    );
  }
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={scored} margin={{ top: 10, right: 30, bottom: 5, left: 10 }}>
          <TrendGradient id="score-gradient" />
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis dataKey="timestamp" tickFormatter={tickFormatter(scored)} {...axisProps} />
          <YAxis width={64} {...axisProps} />
          <Tooltip labelFormatter={formatTime} />
          {threshold !== null && (
            <ReferenceLine
              y={threshold}
              ifOverflow="extendDomain"
              stroke="#ef4444"
              strokeDasharray="4 4"
              label={{
                value: 'Threshold',
                fill: '#ef4444',
                fontSize: 11,
                position: 'insideBottomRight',
              }}
            />
          )}
          <Line
            type="linear"
            isAnimationActive={false}
            dataKey="anomalyScore"
            name="Anomaly score"
            stroke="url(#score-gradient)"
            strokeWidth={3}
            dot={{ r: 4, fill: '#8b5cf6', strokeWidth: 2, stroke: '#fff' }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
