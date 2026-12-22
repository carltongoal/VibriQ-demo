import type { ReactNode } from 'react';
import { Sparkline } from '../chart/Sparkline';
import { ChartControls, chartMargin, Overview, TrendChart } from '../chart/TrendChart';
import { useTimeline } from '../chart/useTimeline';
import { useWidth } from '../chart/useWidth';
import {
  alertTitle,
  deviationText,
  formatDay,
  formatFull,
  formatHz,
  formatShort,
  noAlertsText,
  STATUS,
} from '../format';
import type { Alert, Bridge, ProcessingResult, SystemStatus, TripData } from '../types';
import { Recordings } from './Recordings';
import { SampleDrawing } from './SampleDrawing';
import type { Structure } from './SampleDrawing';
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
  bridge: Bridge;
  trips: TripData[];
  alerts: Alert[];
  results: ProcessingResult[];
  system: SystemStatus;
  drawing: Structure | undefined;
  titleBlock: ReactNode;
}

export function SiteView(props: SiteViewProps) {
  const { bridge, trips, alerts, results, system, drawing, titleBlock } = props;
  const [plotRef, width] = useWidth();
  const timeline = useTimeline(trips, width, chartMargin(width));
  const { selected } = timeline;

  const baseline = bridge.baselineFreqHz;
  const latest = trips.at(-1);
  const shown = selected ?? latest;
  const averageSnr =
    trips.length > 0 ? trips.reduce((sum, trip) => sum + trip.snrDb, 0) / trips.length : null;
  const alertTimes = new Set(alerts.map((alert) => alert.timestamp));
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
            <h1>{bridge.name}</h1>
            <p className="identity">
              {bridge.location} <span>{bridge.id}</span>
            </p>
            <p className="site-status">
              <SiteStatus status={bridge.status} /> {STATUS[bridge.status].meaning}
            </p>
          </div>
          {drawing && (
            <figure>
              <SampleDrawing structure={drawing} />
              <figcaption>Illustration only</figcaption>
            </figure>
          )}
        </header>

        <dl className="metrics">
          <Metric label="Latest peak" value={latest ? formatHz(latest.peakFreqHz) : null} unit="Hz">
            {latest ? deviationText(latest, baseline) : 'No recordings yet'}
          </Metric>
          <Metric label="Baseline" value={baseline === null ? null : formatHz(baseline)} unit="Hz">
            {baseline === null ? 'Not set, so change can’t be shown' : 'Set for this site'}
          </Metric>
          <Metric label="Average SNR" value={averageSnr?.toFixed(1) ?? null} unit="dB">
            <Sparkline trips={trips} field="snrDb" height={22} />
          </Metric>
          <Metric label="Readings" value={String(trips.length)}>
            {trips[0] ? `Since ${formatDay(trips[0].timestamp)}` : 'None received'}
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
                trips={trips}
                baseline={baseline}
                alertTimes={alertTimes}
                scores={scores}
                scoreThreshold={system.anomalyThreshold}
                timeline={timeline}
                width={width}
              />
              {width > 0 && <Overview trips={trips} alertTimes={alertTimes} timeline={timeline} />}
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
                    {alerts.length >= ALERT_LIMIT && ` (latest ${ALERT_LIMIT} marked)`}
                  </span>
                )}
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
          {alerts.length > 0 ? (
            <ol className="alerts">
              {alerts.slice(0, ALERTS_SHOWN).map((alert) => (
                <li key={alert.id}>
                  <button
                    type="button"
                    onClick={() => {
                      const trip = trips.find((t) => t.timestamp === alert.timestamp);
                      if (trip) timeline.select(trip.id);
                    }}
                  >
                    <StatusGlyph kind="warning" />
                    <span>
                      <strong>{alertTitle(alert.type)}</strong>
                      <span>{alert.message}</span>
                      <time>{formatShort(alert.timestamp)}</time>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="quiet">{noAlertsText(bridge, trips.length)}</p>
          )}
        </section>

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
                <dt>Anomaly score</dt>
                <dd>{shownScore?.toPrecision(3) ?? 'Unscored'}</dd>
              </div>
            </dl>
          ) : (
            <p className="quiet">No measurements yet.</p>
          )}
          {!system.scoringEnabled && (
            <p className="quiet">The backend has no model configured to score measurements.</p>
          )}
        </section>
        {titleBlock}
      </aside>
    </main>
  );
}
