import type { ReactNode } from 'react';
import { formatFull } from '../format';
import type { SystemStatus } from '../types';
import { Logo } from './Logo';
import { StatusGlyph } from './Status';
import type { GlyphKind } from './Status';

export type Connection = 'connected' | 'connecting' | 'disconnected' | 'demo';

export const CONNECTION: Record<Connection, { label: string; glyph: GlyphKind }> = {
  connected: { label: 'Connected', glyph: 'good' },
  connecting: { label: 'Connecting', glyph: 'busy' },
  disconnected: { label: 'Disconnected', glyph: 'failed' },
  demo: { label: 'Not used', glyph: 'none' },
};

function Row({ name, glyph, children }: { name: string; glyph: GlyphKind; children: ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>
        <StatusGlyph kind={glyph} />
        <span>{children}</span>
      </dd>
    </div>
  );
}

interface TitleBlockProps {
  title: string;
  lastRecording: string | null;
  connection: Connection;
  /** Null when the current state is not known. */
  system: SystemStatus | null;
  onToggleDemo: (() => void) | undefined;
}

/** The state of the software, kept apart from anything said about a structure. */
export function TitleBlock(props: TitleBlockProps) {
  const { title, lastRecording, connection, system, onToggleDemo } = props;
  const processing = system?.processingCount ?? 0;
  return (
    <section className="title-block" aria-label="System status">
      <p className="title-block-name">
        <Logo size={22} />
        {title}
      </p>
      <dl className="facts">
        <Row name="API" glyph={CONNECTION[connection].glyph}>
          {CONNECTION[connection].label}
        </Row>
        <Row name="Processor" glyph={!system ? 'none' : processing > 0 ? 'busy' : 'good'}>
          {!system ? 'Unknown' : processing > 0 ? `${processing} in progress` : 'Idle'}
        </Row>
        {connection !== 'demo' && (
          <Row name="Anomaly scoring" glyph={system?.scoringEnabled ? 'good' : 'none'}>
            {!system ? 'Unknown' : system.scoringEnabled ? 'On' : 'Off'}
          </Row>
        )}
        <div>
          <dt>{title === 'Fleet' ? 'Last upload' : 'Last recording'}</dt>
          <dd>{lastRecording ? formatFull(lastRecording) : 'None'}</dd>
        </div>
      </dl>
      {onToggleDemo && (
        <button type="button" className="link" onClick={onToggleDemo}>
          {connection === 'demo' ? 'Exit demo' : 'View demo'}
        </button>
      )}
    </section>
  );
}
