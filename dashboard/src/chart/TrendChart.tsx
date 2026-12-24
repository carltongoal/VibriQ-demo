import { Minus, Plus, RotateCcw } from 'lucide-react';
import type { Ref } from 'react';
import { StatusGlyph } from '../components/Status';
import {
  deviationText,
  formatChange,
  formatFull,
  formatHz,
  formatShort,
  formatSigned,
  formatTick,
} from '../format';
import type { Measurement } from '../types';
import { continuousRuns, countByBand, frequencyScale, niceMax, timeOf, timeTicks } from './scales';
import type { RangeDays, Timeline } from './useTimeline';

const TOP = 14;
const FREQUENCY_HEIGHT = 300;
const STRIP_HEIGHT = 48;
const STRIP_GAP = 30;
const AXIS_HEIGHT = 28;
const OVERVIEW_HEIGHT = 34;
const WIDE = 640;

const LEFT = 58;
const BASELINE_LABEL_WIDTH = 72;
const COUNTS_WIDTH = 122;

/** Room for the labels beside the plot. The reading counts are dropped on narrow screens. */
export const chartMargin = (width: number) => ({
  left: LEFT,
  right: BASELINE_LABEL_WIDTH + (width >= WIDE ? COUNTS_WIDTH : 0),
});

const RANGES: { days: RangeDays; label: string }[] = [
  { days: 14, label: '14 days' },
  { days: 30, label: '30 days' },
  { days: null, label: 'All' },
];

interface ChartControlsProps {
  timeline: Timeline;
  /** Set when older readings exist that are not charted, so that "All" would be wrong. */
  latestOnly: number | null;
}

export function ChartControls({ timeline, latestOnly }: ChartControlsProps) {
  const zoomed = timeline.range !== null;
  return (
    <div className="chart-controls">
      <div className="ranges" role="group" aria-label="Date range">
        {RANGES.map(({ days, label }) => (
          <button
            key={label}
            type="button"
            aria-pressed={timeline.range === days}
            disabled={!timeline.canShow(days)}
            onClick={() => {
              timeline.setRange(days);
            }}
          >
            {days === null && latestOnly !== null ? `Latest ${latestOnly}` : label}
          </button>
        ))}
      </div>
      <div className="zoom" role="group" aria-label="Zoom">
        <button type="button" aria-label="Zoom in" onClick={timeline.zoomIn}>
          <Plus size={15} />
        </button>
        <button type="button" aria-label="Zoom out" disabled={!zoomed} onClick={timeline.zoomOut}>
          <Minus size={15} />
        </button>
        <button
          type="button"
          aria-label="Reset zoom"
          disabled={!zoomed}
          onClick={() => {
            timeline.setRange(null);
          }}
        >
          <RotateCcw size={14} />
        </button>
      </div>
    </div>
  );
}

function Marker({ x, y, alert }: { x: number; y: number; alert: boolean }) {
  return alert ? (
    <path className="mark mark-alert" d={`M${x} ${y - 5.5}l5.5 9.5h-11Z`} />
  ) : (
    <circle className="mark" cx={x} cy={y} r="3.2" />
  );
}

interface StripProps {
  label: string;
  top: number;
  points: { id: string; time: number; value: number }[];
  threshold?: number | null;
  timeline: Timeline;
  ticks: number[];
}

/** A second measurement on the same time axis, with its own scale from zero. */
function Strip({ label, top, points, threshold = null, timeline, ticks }: StripProps) {
  const values = points.map((point) => point.value);
  if (threshold !== null) values.push(threshold);
  const max = niceMax(values);
  const bottom = top + STRIP_HEIGHT;
  const right = LEFT + timeline.plotWidth;
  const y = (value: number) => bottom - (Math.max(value, 0) / max) * STRIP_HEIGHT;
  return (
    <g>
      <text className="strip-label" x={LEFT} y={top - 9}>
        {label}
      </text>
      {[0, max / 2, max].map((value) => (
        <line key={value} className="grid" x1={LEFT} x2={right} y1={y(value)} y2={y(value)} />
      ))}
      {[0, max].map((value) => (
        <text key={value} className="axis" x={LEFT - 10} y={y(value) + 4} textAnchor="end">
          {Number(value.toPrecision(3))}
        </text>
      ))}
      {ticks.map((time) => (
        <line
          key={time}
          className="grid grid-time"
          x1={timeline.x(time)}
          x2={timeline.x(time)}
          y1={top}
          y2={bottom}
        />
      ))}
      <g clipPath="url(#plot-clip)">
        {points.map(({ id, time, value }) => (
          <line
            key={id}
            className="strip-bar"
            x1={timeline.x(time)}
            x2={timeline.x(time)}
            y1={bottom}
            y2={y(value)}
          />
        ))}
      </g>
      {threshold !== null && (
        <>
          <line className="threshold" x1={LEFT} x2={right} y1={y(threshold)} y2={y(threshold)} />
          <text className="axis" x={right + 8} y={y(threshold) + 4}>
            Threshold
          </text>
        </>
      )}
    </g>
  );
}

function Tooltip({ measurement, baseline, alert, left, right, top }: TooltipProps) {
  return (
    <div
      className="tooltip"
      style={{
        transform: right
          ? `translate(${left - 14}px, ${top}px) translateX(-100%)`
          : `translate(${left + 14}px, ${top}px)`,
      }}
    >
      <time>{formatShort(measurement.timestamp)}</time>
      <strong>
        {formatHz(measurement.peakFreqHz)} <span className="unit">Hz</span>
      </strong>
      <span>{deviationText(measurement, baseline)}</span>
      <span>Peak-to-background {measurement.peakToBackgroundDb.toFixed(1)} dB</span>
      {alert && (
        <span className="tooltip-alert">
          <StatusGlyph kind="warning" />
          Triggered an alert
        </span>
      )}
    </div>
  );
}

interface TooltipProps {
  measurement: Measurement;
  baseline: number | null;
  alert: boolean;
  left: number;
  right: boolean;
  top: number;
}

interface TrendChartProps {
  measurements: Measurement[];
  baseline: number | null;
  /** Readings that triggered an alert. */
  alertIds: Set<string>;
  /** Anomaly scores by recording. Empty while the backend has no model. */
  scores: Map<string, number>;
  scoreThreshold: number | null;
  timeline: Timeline;
  width: number;
  ref: Ref<HTMLDivElement>;
}

export function TrendChart(props: TrendChartProps) {
  const { measurements, baseline, alertIds, scores, scoreThreshold, timeline, width, ref } = props;
  const { x, plotWidth, hovered, selected, band } = timeline;
  const scale = frequencyScale(measurements, baseline);
  const right = LEFT + plotWidth;
  const bottom = TOP + FREQUENCY_HEIGHT;
  const ratioTop = bottom + STRIP_GAP;
  const densityTop = ratioTop + STRIP_HEIGHT + STRIP_GAP;
  const scoreTop = densityTop + STRIP_HEIGHT + STRIP_GAP;
  const plotBottom = (scores.size > 0 ? scoreTop : densityTop) + STRIP_HEIGHT;
  const height = plotBottom + AXIS_HEIGHT;
  const y = (hz: number) => bottom - scale.position(hz) * FREQUENCY_HEIGHT;

  const { ticks, step } = timeTicks(timeline.domain, plotWidth);
  const counts = [...countByBand(timeline.visible, scale.step / 2)];
  const largestCount = Math.max(...counts.map(([, count]) => count), 1);
  const countsLeft = right + BASELINE_LABEL_WIDTH + 8;
  const countsWidth = COUNTS_WIDTH - 40;
  const bandHeight = Math.min((y(0) - y(scale.step / 2)) * 0.7, 16);

  const focus = band ? undefined : (hovered ?? selected);
  const described = selected ?? measurements.at(-1);
  const isAlert = (measurement: Measurement) => alertIds.has(measurement.id);
  const above = (measurement: Measurement) =>
    baseline !== null && measurement.peakFreqHz > baseline;

  return (
    <div
      ref={ref}
      className="plot"
      style={{ height }}
      tabIndex={0}
      // A slider suits the keyboard behaviour: the arrow keys pick one of an ordered series.
      role="slider"
      aria-label="Reading on the peak frequency chart"
      aria-valuemin={1}
      aria-valuemax={measurements.length}
      aria-valuenow={described ? measurements.indexOf(described) + 1 : 1}
      aria-valuetext={
        described &&
        `${formatFull(described.timestamp)}, ${formatHz(described.peakFreqHz)} Hz, ${deviationText(described, baseline)}`
      }
      onKeyDown={timeline.onKeyDown}
      {...timeline.plotHandlers}
    >
      {width > 0 && (
        <svg width={width} height={height} aria-hidden="true">
          <defs>
            <clipPath id="plot-clip">
              <rect x={LEFT - 8} y="0" width={plotWidth + 16} height={height} />
            </clipPath>
            <marker
              id="dimension-arrow"
              viewBox="0 0 8 6"
              refX="8"
              refY="3"
              markerWidth="8"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path className="dimension-arrow" d="M0 0 8 3 0 6Z" />
            </marker>
          </defs>

          {scale.ticks.map((hz) => (
            <g key={hz}>
              <line className="grid" x1={LEFT} x2={right} y1={y(hz)} y2={y(hz)} />
              <text className="axis" x={LEFT - 10} y={y(hz) + 4} textAnchor="end">
                {formatHz(hz)}
              </text>
              {baseline !== null && Math.abs(y(hz) - y(baseline)) > 24 && (
                <text className="axis axis-change" x={right + 8} y={y(hz) + 4}>
                  {formatChange(hz, baseline)}
                </text>
              )}
            </g>
          ))}
          {ticks.map((time) => (
            <g key={time}>
              <line className="grid grid-time" x1={x(time)} x2={x(time)} y1={TOP} y2={bottom} />
              <text className="axis" x={x(time)} y={height - 8} textAnchor="middle">
                {formatTick(time, step)}
              </text>
            </g>
          ))}
          <path className="frame" d={`M${LEFT} ${TOP}V${bottom}H${right}`} />

          {baseline !== null && (
            <g>
              <line className="baseline" x1={LEFT} x2={right} y1={y(baseline)} y2={y(baseline)} />
              <text className="baseline-label" x={right + 8} y={y(baseline) - 2}>
                Baseline
              </text>
              <text className="baseline-label" x={right + 8} y={y(baseline) + 13}>
                {formatHz(baseline)}
              </text>
            </g>
          )}

          <g clipPath="url(#plot-clip)">
            {continuousRuns(measurements).map((run) => (
              <polyline
                key={run[0]?.id}
                className="trace"
                points={run
                  .map((measurement) => `${x(timeOf(measurement))},${y(measurement.peakFreqHz)}`)
                  .join(' ')}
              />
            ))}
            {continuousRuns(measurements).map((run) => (
              <polyline
                key={run[0]?.id}
                className="mean"
                points={run
                  .map(
                    (measurement) => `${x(timeOf(measurement))},${y(measurement.sevenDayMeanHz)}`,
                  )
                  .join(' ')}
              />
            ))}
            {measurements.map((measurement) => (
              <Marker
                key={measurement.id}
                x={x(timeOf(measurement))}
                y={y(measurement.peakFreqHz)}
                alert={isAlert(measurement)}
              />
            ))}
          </g>

          {width >= WIDE && (
            <g className="counts">
              <text className="strip-label" x={countsLeft} y={TOP - 2}>
                Readings shown
              </text>
              {counts.map(([hz, count]) => {
                const length = (count / largestCount) * countsWidth;
                return (
                  <g key={hz}>
                    <rect
                      x={countsLeft}
                      y={y(hz) - bandHeight / 2}
                      width={length}
                      height={bandHeight}
                    />
                    <text className="axis" x={countsLeft + length + 6} y={y(hz) + 4}>
                      {count}
                    </text>
                  </g>
                );
              })}
            </g>
          )}

          <Strip
            label="Peak-to-background ratio, dB"
            top={ratioTop}
            points={measurements.map((t) => ({
              id: t.id,
              time: timeOf(t),
              value: t.peakToBackgroundDb,
            }))}
            timeline={timeline}
            ticks={ticks}
          />
          <Strip
            label="Peak density, 10⁻³ (m/s²)²/Hz"
            top={densityTop}
            points={measurements.map((m) => ({
              id: m.id,
              time: timeOf(m),
              value: m.peakDensity * 1e3,
            }))}
            timeline={timeline}
            ticks={ticks}
          />
          {scores.size > 0 && (
            <Strip
              label="Anomaly score"
              top={scoreTop}
              points={measurements.flatMap((t) => {
                const value = scores.get(t.id);
                return value === undefined ? [] : [{ id: t.id, time: timeOf(t), value }];
              })}
              threshold={scoreThreshold}
              timeline={timeline}
              ticks={ticks}
            />
          )}

          {band && (
            <rect
              className="band"
              x={band[0]}
              width={band[1] - band[0]}
              y={TOP}
              height={plotBottom - TOP}
            />
          )}
          {focus && (
            <Dimension
              x={x(timeOf(focus))}
              y={y(focus.peakFreqHz)}
              baselineY={baseline === null ? null : y(baseline)}
              label={baseline === null ? '' : formatSigned(focus.peakFreqHz - baseline, 3)}
              bottom={plotBottom}
              flip={x(timeOf(focus)) < LEFT + 90}
            />
          )}
        </svg>
      )}
      {hovered && !band && (
        <Tooltip
          measurement={hovered}
          baseline={baseline}
          alert={isAlert(hovered)}
          left={x(timeOf(hovered))}
          right={x(timeOf(hovered)) > LEFT + plotWidth * 0.6}
          top={above(hovered) ? bottom - 112 : TOP + 6}
        />
      )}
    </div>
  );
}

interface DimensionProps {
  x: number;
  y: number;
  baselineY: number | null;
  label: string;
  bottom: number;
  flip: boolean;
}

/** Marks the reading in focus and measures it from the baseline, as on an engineering drawing. */
function Dimension({ x, y, baselineY, label, bottom, flip }: DimensionProps) {
  const side = flip ? 1 : -1;
  const lineX = x + 24 * side;
  return (
    <g>
      <line className="cursor" x1={x} x2={x} y1={TOP} y2={bottom} />
      <circle className="focus" cx={x} cy={y} r="7.5" />
      {baselineY !== null && Math.abs(baselineY - y) > 18 && (
        <>
          <line className="dimension" x1={x} x2={x + 30 * side} y1={y} y2={y} />
          <line
            className="dimension"
            x1={lineX}
            x2={lineX}
            y1={baselineY}
            y2={y}
            markerStart="url(#dimension-arrow)"
            markerEnd="url(#dimension-arrow)"
          />
          <text
            className="dimension-label"
            x={lineX + 8 * side}
            y={(baselineY + y) / 2 + 4}
            textAnchor={flip ? 'start' : 'end'}
          >
            {label}
          </text>
        </>
      )}
    </g>
  );
}

interface OverviewProps {
  measurements: Measurement[];
  alertIds: Set<string>;
  timeline: Timeline;
}

/** Every reading in miniature, with the visible range as a movable window. */
export function Overview({ measurements, alertIds, timeline }: OverviewProps) {
  const { overviewX, domain, plotWidth } = timeline;
  const [left, right] = [overviewX(domain[0]), overviewX(domain[1])];
  return (
    <svg
      className="overview"
      width="100%"
      height={OVERVIEW_HEIGHT}
      aria-hidden="true"
      {...timeline.overviewHandlers}
    >
      <rect className="overview-track" x={LEFT} width={plotWidth} height={OVERVIEW_HEIGHT} />
      {measurements.map((measurement) => {
        const alert = alertIds.has(measurement.id);
        const inset = alert ? 5 : 9;
        return (
          <line
            key={measurement.id}
            className={alert ? 'overview-tick overview-tick-alert' : 'overview-tick'}
            x1={overviewX(timeOf(measurement))}
            x2={overviewX(timeOf(measurement))}
            y1={inset}
            y2={OVERVIEW_HEIGHT - inset}
          />
        );
      })}
      <rect
        className="overview-window"
        x={left}
        y="0.5"
        width={Math.max(right - left, 1)}
        height={OVERVIEW_HEIGHT - 1}
      />
      {[left, right].map((edge, i) => (
        <rect
          key={i}
          className="overview-handle"
          x={edge - 2}
          y={OVERVIEW_HEIGHT / 2 - 7}
          width="4"
          height="14"
          rx="1"
        />
      ))}
    </svg>
  );
}
