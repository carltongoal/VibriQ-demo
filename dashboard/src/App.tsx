import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FleetView } from './components/FleetView';
import { Logo } from './components/Logo';
import { SiteView } from './components/SiteView';
import { StatusGlyph } from './components/Status';
import { CONNECTION, TitleBlock } from './components/TitleBlock';
import type { Connection } from './components/TitleBlock';
import { createSampleData, SAMPLE_DRAWINGS } from './services/sampleData';
import { useDashboardData } from './services/useDashboardData';

export default function App() {
  const [siteId, setSiteId] = useState<string | null>(null);
  const [showSample, setShowSample] = useState(false);
  const live = useDashboardData(!showSample);
  const sample = useMemo(() => (showSample ? createSampleData() : null), [showSample]);

  const data = sample ?? live.data;
  const error = showSample ? null : live.error;
  const site = data?.bridges.find((bridge) => bridge.id === siteId);
  const drawings = showSample ? SAMPLE_DRAWINGS : {};

  let connection: Connection = 'connecting';
  if (showSample) connection = 'sample';
  else if (error !== null) connection = 'disconnected';
  else if (data) connection = 'connected';

  const open = (id: string | null) => {
    setSiteId(id);
    window.scrollTo(0, 0);
  };

  const titleBlock = (
    <TitleBlock
      title={site?.name ?? 'Fleet'}
      lastRecording={site ? site.lastUpdate : (data?.results[0]?.timestamp ?? null)}
      connection={connection}
      system={error === null ? (data?.systemStatus ?? null) : null}
      onToggleSample={() => {
        open(null);
        setShowSample(!showSample);
      }}
    />
  );

  // The site list can be wider than a phone, so the open site is scrolled into view.
  const nav = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const current = nav.current?.querySelector<HTMLElement>('[aria-current]');
    if (nav.current && current) {
      nav.current.scrollLeft =
        current.offsetLeft -
        nav.current.offsetLeft -
        (nav.current.clientWidth - current.offsetWidth) / 2;
    }
  }, [siteId]);

  return (
    <>
      <header className="bar">
        <button
          type="button"
          className="brand"
          aria-label="VibriQ home"
          onClick={() => {
            open(null);
          }}
        >
          <Logo size={26} />
          VibriQ
        </button>
        <nav ref={nav} aria-label="Sites">
          <button
            type="button"
            aria-current={site ? undefined : 'page'}
            onClick={() => {
              open(null);
            }}
          >
            Fleet
          </button>
          {data?.bridges.map((bridge) => (
            <button
              key={bridge.id}
              type="button"
              aria-current={bridge === site ? 'page' : undefined}
              onClick={() => {
                open(bridge.id);
              }}
            >
              {bridge.status === 'WARNING' && <StatusGlyph kind="warning" />}
              {bridge.name}
            </button>
          ))}
        </nav>
        <p className="bar-status">
          <StatusGlyph kind={CONNECTION[connection].glyph} />
          API {CONNECTION[connection].label.toLowerCase()}
        </p>
      </header>

      {showSample && (
        <p className="notice notice-sample" role="status">
          <strong>Sample data.</strong> These sites and values are invented and are not
          measurements.
        </p>
      )}
      {error !== null && data && (
        <p className="notice notice-error" role="alert">
          <strong>Connection lost: {error}.</strong> The last data received is shown below.
          Retrying.
        </p>
      )}

      {data && site && (
        <SiteView
          key={site.id}
          bridge={site}
          trips={data.trips[site.id] ?? []}
          alerts={data.alerts[site.id] ?? []}
          results={data.results.filter((result) => result.bridgeId === site.id)}
          system={data.systemStatus}
          drawing={drawings[site.id]}
          titleBlock={titleBlock}
        />
      )}
      {data && !site && (
        <FleetView data={data} drawings={drawings} onOpen={open} titleBlock={titleBlock} />
      )}
      {!data && (
        <main className="sheet">
          <div className="work">
            {error === null ? (
              <div role="status">
                <p className="quiet">Loading data from the VibriQ backend…</p>
                <div className="skeleton" />
                <div className="skeleton skeleton-tall" />
                <div className="skeleton" />
              </div>
            ) : (
              <div role="alert" className="unavailable">
                <h1>Unable to load data from the backend</h1>
                <p>
                  {error}. The dashboard keeps retrying, and data appears once a request succeeds.
                </p>
              </div>
            )}
          </div>
          <aside className="notes">{titleBlock}</aside>
        </main>
      )}
    </>
  );
}
