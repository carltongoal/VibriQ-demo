import { useLayoutEffect, useRef, useState } from 'react';
import type { DashboardData } from '../types';
import { FleetView } from './FleetView';
import { Logo } from './Logo';
import { SiteView } from './SiteView';
import { StatusGlyph } from './Status';
import { CONNECTION, TitleBlock } from './TitleBlock';
import type { Connection } from './TitleBlock';

interface WorkspaceProps {
  data: DashboardData | null;
  error: string | null;
  /** Null while viewing the demo, which needs no account. */
  account: { email: string; signOut: () => Promise<void> } | null;
  onToggleDemo: () => void;
}

/** The header, the fleet page and the site pages. */
export function Workspace({ data, error, account, onToggleDemo }: WorkspaceProps) {
  const [siteId, setSiteId] = useState<string | null>(
    account ? null : (data?.sites[0]?.id ?? null),
  );
  const [signOutFailed, setSignOutFailed] = useState(false);
  const site = data?.sites.find((candidate) => candidate.id === siteId);
  const overall = site && data?.summaries[site.id];

  let connection: Connection = 'connecting';
  if (!account) connection = 'demo';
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
      onToggleDemo={onToggleDemo}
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
          {data?.sites.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-current={option === site ? 'page' : undefined}
              onClick={() => {
                open(option.id);
              }}
            >
              {option.status === 'WARNING' && <StatusGlyph kind="warning" />}
              {option.name}
            </button>
          ))}
        </nav>
        <p className={account ? 'bar-status' : 'bar-status bar-demo'}>
          <StatusGlyph kind={CONNECTION[connection].glyph} />
          {account ? `API ${CONNECTION[connection].label.toLowerCase()}` : 'Demo: simulated data'}
        </p>
        {account && (
          <p className="account">
            <span>{account.email}</span>
            <button
              type="button"
              className="link"
              onClick={() => {
                account.signOut().catch(() => {
                  setSignOutFailed(true);
                });
              }}
            >
              Sign out
            </button>
          </p>
        )}
      </header>

      {signOutFailed && (
        <p className="notice notice-error" role="alert">
          <strong>You are still signed in.</strong> The server could not be reached to sign you out.
          Try again.
        </p>
      )}
      {error !== null && data && (
        <p className="notice notice-error" role="alert">
          <strong>Connection lost: {error}.</strong> The last data received is shown below.
          Retrying.
        </p>
      )}

      {data && site && overall && (
        <SiteView
          key={site.id}
          site={site}
          overall={overall}
          measurements={data.measurements[site.id] ?? []}
          alerts={data.alerts[site.id] ?? []}
          results={data.results.filter((result) => result.siteId === site.id)}
          system={data.systemStatus}
          titleBlock={titleBlock}
        />
      )}
      {data && !overall && <FleetView data={data} onOpen={open} titleBlock={titleBlock} />}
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
