import type { ReactNode } from 'react';
import { Sparkline } from '../chart/Sparkline';
import { deviationText, formatHz, formatShort, STATUS } from '../format';
import type { DashboardData } from '../types';
import { Recordings } from './Recordings';
import { SiteStatus } from './Status';

interface FleetViewProps {
  data: DashboardData;
  onOpen: (id: string) => void;
  titleBlock: ReactNode;
}

export function FleetView({ data, onOpen, titleBlock }: FleetViewProps) {
  const { sites, results } = data;
  return (
    <main className="sheet">
      <div className="work">
        <header>
          <h1>Fleet</h1>
          <p className="identity">
            {sites.length} monitored {sites.length === 1 ? 'site' : 'sites'}
          </p>
        </header>
        <ul className="schedule">
          {sites.map((site) => {
            const measurements = data.measurements[site.id] ?? [];
            const alerts = data.alerts[site.id] ?? [];
            const latest = measurements.at(-1);
            return (
              <li key={site.id}>
                <button
                  type="button"
                  onClick={() => {
                    onOpen(site.id);
                  }}
                >
                  <span className="schedule-site">
                    <strong>{site.name}</strong>
                    <span>{site.location}</span>
                    <SiteStatus status={site.status} />
                  </span>
                  <Sparkline
                    measurements={measurements}
                    field="peakFreqHz"
                    height={64}
                    baseline={site.baselineFreqHz}
                    alertIds={new Set(alerts.map((alert) => alert.measurementId))}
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
                      {site.baselineFreqHz === null
                        ? 'Baseline not set'
                        : `Baseline ${formatHz(site.baselineFreqHz)} Hz`}
                    </span>
                    {latest && site.baselineFreqHz !== null && (
                      <span>{deviationText(latest, site.baselineFreqHz)}</span>
                    )}
                    <span>
                      {site.lastUpdate ? formatShort(site.lastUpdate) : 'No recordings yet'}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <section aria-labelledby="recordings">
          <h2 id="recordings">Recent recordings</h2>
          <Recordings results={results} siteNames={new Map(sites.map((b) => [b.id, b.name]))} />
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
