import type { ReactNode } from 'react';
import { Sparkline } from '../chart/Sparkline';
import { deviationText, formatHz, formatShort, STATUS } from '../format';
import type { Structure } from './SampleDrawing';
import { SampleDrawing } from './SampleDrawing';
import type { DashboardData } from '../types';
import { Recordings } from './Recordings';
import { SiteStatus } from './Status';

interface FleetViewProps {
  data: DashboardData;
  drawings: Record<string, Structure>;
  onOpen: (id: string) => void;
  titleBlock: ReactNode;
}

export function FleetView({ data, drawings, onOpen, titleBlock }: FleetViewProps) {
  const { bridges, results } = data;
  return (
    <main className="sheet">
      <div className="work">
        <header>
          <h1>Fleet</h1>
          <p className="identity">
            {bridges.length} monitored {bridges.length === 1 ? 'site' : 'sites'}
          </p>
        </header>
        <ul className="schedule">
          {bridges.map((bridge) => {
            const trips = data.trips[bridge.id] ?? [];
            const alerts = data.alerts[bridge.id] ?? [];
            const latest = trips.at(-1);
            const drawing = drawings[bridge.id];
            return (
              <li key={bridge.id}>
                <button
                  type="button"
                  className={drawing ? 'with-drawing' : undefined}
                  onClick={() => {
                    onOpen(bridge.id);
                  }}
                >
                  {drawing && <SampleDrawing structure={drawing} />}
                  <span className="schedule-site">
                    <strong>{bridge.name}</strong>
                    <span>{bridge.location}</span>
                    <SiteStatus status={bridge.status} />
                  </span>
                  <Sparkline
                    trips={trips}
                    field="peakFreqHz"
                    height={64}
                    baseline={bridge.baselineFreqHz}
                    alertTimes={new Set(alerts.map((alert) => alert.timestamp))}
                  />
                  <span className="schedule-values">
                    <span className="value">
                      {latest ? (
                        <>
                          {formatHz(latest.peakFreqHz)} <span className="unit">Hz</span>
                        </>
                      ) : (
                        '—'
                      )}
                    </span>
                    <span>
                      {bridge.baselineFreqHz === null
                        ? 'Baseline not set'
                        : `Baseline ${formatHz(bridge.baselineFreqHz)} Hz`}
                    </span>
                    {latest && bridge.baselineFreqHz !== null && (
                      <span>{deviationText(latest, bridge.baselineFreqHz)}</span>
                    )}
                    <span>
                      {bridge.lastUpdate ? formatShort(bridge.lastUpdate) : 'No recordings yet'}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <section aria-labelledby="recordings">
          <h2 id="recordings">Recent recordings</h2>
          <Recordings results={results} siteNames={new Map(bridges.map((b) => [b.id, b.name]))} />
        </section>
      </div>
      <aside className="notes">
        <section aria-labelledby="key">
          <h2 id="key">Reading the status</h2>
          <dl className="key">
            {(['OK', 'WARNING', 'UNASSESSED'] as const).map((status) => (
              <div key={status}>
                <dt>
                  <SiteStatus status={status} />
                </dt>
                <dd>{STATUS[status].meaning}</dd>
              </div>
            ))}
          </dl>
          <p className="quiet">
            Status describes readings. It does not assess a structure’s condition.
          </p>
        </section>
        {titleBlock}
      </aside>
    </main>
  );
}
