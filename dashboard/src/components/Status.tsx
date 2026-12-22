import { STATUS } from '../format';
import type { SiteStatusName } from '../types';

export type GlyphKind = 'good' | 'warning' | 'failed' | 'none' | 'busy';

/** The states differ in shape as well as colour. */
export function StatusGlyph({ kind }: { kind: GlyphKind }) {
  return (
    <svg className={`glyph glyph-${kind}`} viewBox="0 0 12 12" aria-hidden="true">
      {kind === 'good' && <circle cx="6" cy="6" r="4" fill="currentColor" />}
      {kind === 'warning' && <path d="M6 1 11.4 10.8H.6Z" fill="currentColor" />}
      {kind === 'failed' && <path d="m2.5 2.5 7 7m0-7-7 7" stroke="currentColor" strokeWidth="2" />}
      {(kind === 'none' || kind === 'busy') && (
        <circle cx="6" cy="6" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.4" />
      )}
      {kind === 'busy' && <path d="M6 2.4a3.6 3.6 0 0 1 0 7.2Z" fill="currentColor" />}
    </svg>
  );
}

const GLYPHS: Record<SiteStatusName, GlyphKind> = {
  OK: 'good',
  WARNING: 'warning',
  UNASSESSED: 'none',
};

export function SiteStatus({ status }: { status: SiteStatusName }) {
  return (
    <span className={`status status-${status.toLowerCase()}`}>
      <StatusGlyph kind={GLYPHS[status]} />
      {STATUS[status].label}
    </span>
  );
}
