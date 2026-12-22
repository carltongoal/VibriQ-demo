import type { BridgeStatus } from '../types';

export const statusStyles: Record<BridgeStatus, { bar: string; badge: string; tile: string }> = {
  OK: {
    bar: 'from-emerald-400 to-emerald-600',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    tile: 'bg-linear-to-br from-emerald-50 to-emerald-100/30 border-emerald-200',
  },
  WARNING: {
    bar: 'from-amber-400 to-amber-600',
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
    tile: 'bg-linear-to-br from-amber-50 to-amber-100/30 border-amber-200',
  },
  UNASSESSED: {
    bar: 'from-purple-400 to-purple-600',
    badge: 'bg-purple-50 text-purple-700 border-purple-200',
    tile: 'bg-linear-to-br from-slate-50 to-slate-100/30 border-slate-200',
  },
};
