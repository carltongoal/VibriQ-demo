import { SignalExample } from './SignalExample';
import type { ReactNode } from 'react';
import { Sparkline } from '../chart/Sparkline';
import { ChartControls, chartMargin, Overview, TrendChart } from '../chart/TrendChart';
import { summarise, weeklyMean } from '../chart/scales';
import { useTimeline } from '../chart/useTimeline';
import { useWidth } from '../chart/useWidth';
import {
  alertTitle,
  deviationText,
  formatChange,
  formatDay,
  formatFull,
  formatHz,
  formatShort,
  noAlertsText,
  STATUS,
} from '../format';
import type { Alert, Site, ProcessingResult, SystemStatus, Measurement } from '../types';
import { Recordings } from './Recordings';
import { SiteStatus, StatusGlyph } from './Status';

/** The API returns this many alerts for each site, so older ones cannot be marked. */
const ALERT_LIMIT = 20;
const ALERTS_SHOWN = 5;

interface MetricProps {
  label: string;
  value: string | null;
  unit?: string;
  children?: ReactNode;
}

function Metric({ label, value, unit, children }: MetricProps) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="value">
        {value ?? '—'}
        {value !== null && unit && <span className="unit"> {unit}</span>}
      </dd>
      <dd className="metric-note">{children}</dd>
    </div>
  );
}

interface SiteViewProps {
  site: Site;
  measurements: Measurement[];
  alerts: Alert[];
  results: ProcessingResult[];
  system: SystemStatus;
  titleBlock: ReactNode;
  tolerance?: { percent: number; setPercent: (value: number) => void };
}

export function SiteView(props: SiteViewProps) {
  const { site, measurements, alerts, results, system, titleBlock, tolerance } = props;
  const [plotRef, width] = useWidth();
  const timeline = useTimeline(measurements, width, chartMargin(width));
  const { selected } = timeline;

  const baseline = site.baselineFreqHz;
  const latest = measurements.at(-1);
  const shown = selected ?? latest;
  const averageSnr =
    measurements.length > 0
      ? measurements.reduce((sum, measurement) => sum + measurement.snrDb, 0) / measurements.length
      : null;
  const alertIds = new Set(alerts.map((alert) => alert.measurementId));
  const lastWeek = latest && weeklyMean(measurements, latest);
  const summary = summarise(timeline.visible);
  const scores = new Map(
    results.flatMap(({ id, anomalyScore }) =>
      anomalyScore === null ? [] : [[id, anomalyScore] as const],
    ),
  );
  const shownScore = shown && scores.get(shown.id);

  return (
    <main className="sheet">
      <div className="work">
        <header className="site-header">
          <div>
            <h1>{site.name}</h1>
            <p className="identity">
              {site.location} <span>{site.id}</span>
            </p>
            <p className="site-status">
              <SiteStatus status={site.status} /> {STATUS[site.status].meaning}
            </p>
          </div>
        </header>

        <dl className="metrics">
          <Metric label="Latest peak" value={latest ? formatHz(latest.peakFreqHz) : null} unit="Hz">
            {latest ? deviationText(latest, baseline) : 'No recordings yet'}
          </Metric>
          <Metric label="Baseline" value={baseline === null ? null : formatHz(baseline)} unit="Hz">
            {baseline === null ? 'Not set, so change can’t be shown' : 'Set for this site'}
          </Metric>
          <Metric label="7-day mean" value={lastWeek ? formatHz(lastWeek) : null} unit="Hz">
            {lastWeek && baseline !== null && `${formatChange(lastWeek, baseline)} from baseline`}
          </Metric>
          <Metric label="Average SNR" value={averageSnr?.toFixed(1) ?? null} unit="dB">
            <Sparkline measurements={measurements} field="snrDb" height={22} />
          </Metric>
          <Metric label="Readings" value={String(measurements.length)}>
            {measurements[0] ? `Since ${formatDay(measurements[0].timestamp)}` : 'None received'}
          </Metric>
        </dl>

        <section className="trend" aria-labelledby="trend">
          <div className="trend-header">
            <h2 id="trend">
              Peak frequency <span className="unit">Hz</span>
            </h2>
            {latest && <ChartControls timeline={timeline} />}
          </div>
          {latest ? (
            <>
              <TrendChart
                ref={plotRef}
                measurements={measurements}
                baseline={baseline}
                alertIds={alertIds}
                scores={scores}
                scoreThreshold={system.anomalyThreshold}
                timeline={timeline}
                width={width}
              />
              {width > 0 && (
                <Overview measurements={measurements} alertIds={alertIds} timeline={timeline} />
              )}
              <p className="legend">
                <span>
                  <svg viewBox="0 0 12 12" aria-hidden="true">
                    <circle className="mark" cx="6" cy="6" r="3.2" />
                  </svg>
                  Reading
                </span>
                {alerts.length > 0 && (
                  <span>
                    <svg viewBox="0 0 12 12" aria-hidden="true">
                      <path className="mark mark-alert" d="M6 1l5 9.5H1Z" />
                    </svg>
                    Triggered an alert
                    {!tolerance &&
                      alerts.length >= ALERT_LIMIT &&
                      ` (latest ${ALERT_LIMIT} marked)`}
                  </span>
                )}
                <span>
                  <svg viewBox="0 0 12 12" aria-hidden="true">
                    <path className="mean" d="M0 6h12" />
                  </svg>
                  7-day mean
                </span>
                <span>Lines break after three days without a reading.</span>
                <span className="mouse-only">Drag to zoom.</span>
              </p>
            </>
          ) : (
            <div className="no-chart">
              <h3>No measurements yet</h3>
              <p>The chart starts with the first recording that passes the quality checks.</p>
            </div>
          )}
        </section>

        {tolerance && shown && baseline !== null && (
          <SignalExample frequency={shown.peakFreqHz} baseline={baseline} />
        )}
        <section aria-labelledby="recordings">
          <h2 id="recordings">Recordings</h2>
          <Recordings results={results} selectedId={selected?.id} onSelect={timeline.select} />
        </section>
      </div>

      <aside className="notes">
        <section aria-labelledby="alerts">
          <h2 id="alerts">
            Alerts {alerts.length > 0 && <span className="alert-count">{alerts.length}</span>}
          </h2>
          {tolerance && (
            <label className="demo-limit">
              Demo tolerance{' '}
              <select
                value={tolerance.percent}
                onChange={(event) => {
                  tolerance.setPercent(Number(event.target.value));
                }}
              >
                {[0.5, 1, 1.5, 2, 3].map((value) => (
                  <option key={value} value={value}>
                    ±{value}%
                  </option>
                ))}
              </select>
            </label>
          )}
          {alerts.length > 0 && (
            <p className="quiet">Flags describe readings, not the condition of the structure.</p>
          )}
          {alerts.length > 0 ? (
            <ol className="alerts">
              {alerts.slice(0, ALERTS_SHOWN).map((alert) => (
                <li key={alert.id}>
                  <button
                    type="button"
                    disabled={!measurements.some((reading) => reading.id === alert.measurementId)}
                    onClick={() => {
                      timeline.select(alert.measurementId);
                    }}
                  >
                    <StatusGlyph kind="warning" />
                    <span>
                      <strong>{alertTitle(alert.type)}</strong>
                      <span>{alert.message}</span>
                      <time>{formatShort(alert.timestamp)}</time>
                      {!measurements.some((reading) => reading.id === alert.measurementId) && (
                        <span>Outside the available history</span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="quiet">{noAlertsText(site, measurements.length)}</p>
          )}
        </section>

        {summary && (
          <section aria-labelledby="statistics">
            <h2 id="statistics">
              Statistics <span className="aside">{timeline.visible.length} readings shown</span>
            </h2>
            <dl className="facts">
              <div>
                <dt>Mean</dt>
                <dd>{formatHz(summary.mean)} Hz</dd>
              </div>
              <div>
                <dt>Standard deviation</dt>
                <dd>
                  {formatHz(summary.deviation)} Hz (
                  {((summary.deviation / summary.mean) * 100).toFixed(2)}%)
                </dd>
              </div>
              <div>
                <dt>Lowest</dt>
                <dd>
                  {formatHz(summary.low)} Hz
                  {baseline !== null && ` (${formatChange(summary.low, baseline)})`}
                </dd>
              </div>
              <div>
                <dt>Highest</dt>
                <dd>
                  {formatHz(summary.high)} Hz
                  {baseline !== null && ` (${formatChange(summary.high, baseline)})`}
                </dd>
              </div>
            </dl>
          </section>
        )}

        <section aria-labelledby="recording">
          <h2 id="recording">
            {selected ? 'Selected recording' : 'Latest recording'}
            {selected && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  timeline.select(null);
                }}
              >
                Clear
              </button>
            )}
          </h2>
          {shown ? (
            <dl className="facts">
              <div>
                <dt>Recorded</dt>
                <dd>{formatFull(shown.timestamp)}</dd>
              </div>
              <div>
                <dt>Peak frequency</dt>
                <dd>{formatHz(shown.peakFreqHz)} Hz</dd>
              </div>
              <div>
                <dt>Measured rate</dt>
                <dd>{shown.sampleRateHz.toFixed(1)} Hz</dd>
              </div>
              <div>
                <dt>Duration</dt>
                <dd>{shown.durationS.toFixed(1)} s</dd>
              </div>
              <div>
                <dt>SNR</dt>
                <dd>{shown.snrDb.toFixed(1)} dB</dd>
              </div>
              <div>
                <dt>Peak density</dt>
                <dd>{(shown.peakPower * 1e3).toPrecision(3)} × 10⁻³ (m/s²)²/Hz</dd>
              </div>
              {!tolerance && (
                <div>
                  <dt>Anomaly score</dt>
                  <dd>{shownScore?.toPrecision(3) ?? 'Unscored'}</dd>
                </div>
              )}
            </dl>
          ) : (
            <p className="quiet">No measurements yet.</p>
          )}
          {!tolerance && !system.scoringEnabled && (
            <p className="quiet">The backend has no model configured to score measurements.</p>
          )}
        </section>
        {titleBlock}
      </aside>
    </main>
  );
}
