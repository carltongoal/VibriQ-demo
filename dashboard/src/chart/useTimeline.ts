import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { Measurement } from '../types';
import { DAY, HOUR, timeOf } from './scales';
import type { Domain } from './scales';

export type RangeDays = 14 | 30 | null;

const ZOOM_STEP = 0.6;
const ANIMATION_MS = 220;
const DRAG_THRESHOLD_PX = 5;
const HANDLE_REACH_PX = 9;

/** 'all' and 'last' stay attached to the newest reading as polling brings more. */
type View = { kind: 'all' } | { kind: 'last'; days: 14 | 30 } | { kind: 'custom'; domain: Domain };

interface Drag {
  mode: 'band' | 'pan' | 'left' | 'right';
  x: number;
  from: Domain;
}

function fullDomain(measurements: Measurement[]): Domain {
  const first = measurements[0];
  const last = measurements.at(-1);
  if (!first || !last) return [0, DAY];
  const span = timeOf(last) - timeOf(first);
  const pad = span > 0 ? span * 0.02 : 12 * HOUR;
  return [timeOf(first) - pad, timeOf(last) + pad];
}

function clamp([start, end]: Domain, full: Domain): Domain {
  const available = full[1] - full[0];
  const smallest = Math.min(HOUR, available);
  const span = Math.min(Math.max(end - start, smallest), available);
  const wanted = end - start < smallest ? (start + end - span) / 2 : start;
  const from = Math.min(Math.max(wanted, full[0]), full[1] - span);
  return [from, from + span];
}

function resolve(view: View, full: Domain): Domain {
  if (view.kind === 'all') return full;
  if (view.kind === 'last') return clamp([full[1] - view.days * DAY, full[1]], full);
  return clamp(view.domain, full);
}

const localX = (event: PointerEvent) =>
  event.clientX - event.currentTarget.getBoundingClientRect().left;

/**
 * Time axis behaviour: zooming, panning, the snapping cursor, selection and the keyboard. It
 * knows nothing about appearance.
 */
export function useTimeline(
  measurements: Measurement[],
  width: number,
  margin: { left: number; right: number },
) {
  const [view, setView] = useState<View>({ kind: 'all' });
  const [animated, setAnimated] = useState<Domain | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [band, setBand] = useState<Domain | null>(null); // pixels, while dragging out a range
  const frame = useRef(0);
  const drag = useRef<Drag | null>(null);

  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
    },
    [],
  );

  const full = fullDomain(measurements);
  const domain = animated ?? resolve(view, full);
  const span = domain[1] - domain[0];
  const plotWidth = Math.max(width - margin.left - margin.right, 1);

  const scale = (time: number, [start, end]: Domain) =>
    margin.left + ((time - start) / (end - start)) * plotWidth;
  const x = (time: number) => scale(time, domain);
  const overviewX = (time: number) => scale(time, full);
  const timeAt = (px: number, [start, end]: Domain) =>
    start + ((px - margin.left) / plotWidth) * (end - start);

  const visible = measurements.filter(
    (measurement) => timeOf(measurement) >= domain[0] && timeOf(measurement) <= domain[1],
  );
  const find = (id: string | null) => measurements.find((measurement) => measurement.id === id);
  const selected = find(selectedId);

  const show = (next: View, animate = false) => {
    cancelAnimationFrame(frame.current);
    setView(next);
    if (!animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setAnimated(null);
      return;
    }
    const target = resolve(next, full);
    const started = performance.now();
    const step = (now: number) => {
      const progress = Math.min((now - started) / ANIMATION_MS, 1);
      const eased = 1 - (1 - Math.max(progress, 0)) ** 4;
      const between = (from: number, to: number) => from + (to - from) * eased;
      if (progress < 1) {
        setAnimated([between(domain[0], target[0]), between(domain[1], target[1])]);
        frame.current = requestAnimationFrame(step);
      } else {
        setAnimated(null);
      }
    };
    setAnimated(domain);
    frame.current = requestAnimationFrame(step);
  };

  const showCustom = (next: Domain, animate = false) => {
    const target = clamp(next, full);
    const isFull = target[1] - target[0] >= (full[1] - full[0]) * 0.999;
    show(isFull ? { kind: 'all' } : { kind: 'custom', domain: target }, animate);
  };

  const zoom = (factor: number) => {
    const pivot =
      selected && visible.includes(selected) ? timeOf(selected) : (domain[0] + domain[1]) / 2;
    showCustom([pivot - (pivot - domain[0]) * factor, pivot + (domain[1] - pivot) * factor]);
  };

  const select = (id: string | null) => {
    setSelectedId(id);
    const measurement = find(id);
    if (!measurement) return;
    const time = timeOf(measurement);
    if (time < domain[0] || time > domain[1]) showCustom([time - span / 2, time + span / 2]);
  };

  const nearest = (px: number) => {
    let best: Measurement | undefined;
    for (const measurement of visible) {
      if (!best || Math.abs(x(timeOf(measurement)) - px) < Math.abs(x(timeOf(best)) - px))
        best = measurement;
    }
    return best;
  };

  const plotHandlers = {
    onPointerDown: (event: PointerEvent) => {
      if (event.button !== 0) return;
      // A finger on the chart scrolls the page or taps a reading. Only a mouse drags a range.
      if (event.pointerType === 'mouse') event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { mode: 'band', x: localX(event), from: domain };
    },
    onPointerMove: (event: PointerEvent) => {
      const px = Math.min(Math.max(localX(event), margin.left), margin.left + plotWidth);
      const start = drag.current?.x;
      const dragging = start !== undefined && event.pointerType === 'mouse';
      if (dragging && (band || Math.abs(px - start) > DRAG_THRESHOLD_PX)) {
        setHoveredId(null);
        setBand([Math.min(start, px), Math.max(start, px)]);
      } else {
        setHoveredId(nearest(px)?.id ?? null);
      }
    },
    onPointerUp: (event: PointerEvent) => {
      if (band) {
        showCustom([timeAt(band[0], domain), timeAt(band[1], domain)], true);
        setBand(null);
      } else if (drag.current) {
        const id = nearest(localX(event))?.id ?? null;
        setSelectedId(id === selectedId ? null : id);
      }
      drag.current = null;
    },
    onPointerCancel: () => {
      drag.current = null;
      setBand(null);
      setHoveredId(null);
    },
    onPointerLeave: () => {
      if (!drag.current) setHoveredId(null);
    },
  };

  const overviewHandlers = {
    onPointerDown: (event: PointerEvent) => {
      const px = localX(event);
      const [left, right] = [overviewX(domain[0]), overviewX(domain[1])];
      event.currentTarget.setPointerCapture(event.pointerId);
      let from = domain;
      let mode: Drag['mode'] = 'pan';
      if (Math.abs(px - left) < HANDLE_REACH_PX) mode = 'left';
      else if (Math.abs(px - right) < HANDLE_REACH_PX) mode = 'right';
      else if (px < left || px > right) {
        const time = timeAt(px, full);
        from = clamp([time - span / 2, time + span / 2], full);
        showCustom(from);
      }
      drag.current = { mode, x: px, from };
    },
    onPointerMove: (event: PointerEvent) => {
      if (!drag.current) return;
      const { mode, x: start, from } = drag.current;
      const moved = ((localX(event) - start) / plotWidth) * (full[1] - full[0]);
      if (mode === 'pan') showCustom([from[0] + moved, from[1] + moved]);
      else if (mode === 'left') showCustom([Math.min(from[0] + moved, from[1] - HOUR), from[1]]);
      else showCustom([from[0], Math.max(from[1] + moved, from[0] + HOUR)]);
    },
    onPointerUp: () => {
      drag.current = null;
    },
    onPointerCancel: () => {
      drag.current = null;
    },
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const last = measurements.length - 1;
    const index = selected ? measurements.indexOf(selected) : last;
    const move = (to: number) => {
      select(measurements[Math.min(Math.max(to, 0), last)]?.id ?? null);
    };
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowDown':
        move(index - 1);
        break;
      case 'ArrowRight':
      case 'ArrowUp':
        move(index + 1);
        break;
      case 'Home':
        move(0);
        break;
      case 'End':
        move(last);
        break;
      case '+':
      case '=':
        zoom(ZOOM_STEP);
        break;
      case '-':
        zoom(1 / ZOOM_STEP);
        break;
      case '0':
        show({ kind: 'all' });
        break;
      case 'Escape':
        setSelectedId(null);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  return {
    domain,
    full,
    plotWidth,
    visible,
    band,
    selected,
    hovered: find(hoveredId),
    range: view.kind === 'all' ? null : view.kind === 'last' ? view.days : ('custom' as const),
    x,
    overviewX,
    select,
    canShow: (days: RangeDays) => days === null || full[1] - full[0] > days * DAY,
    setRange: (days: RangeDays) => {
      show(days === null ? { kind: 'all' } : { kind: 'last', days }, true);
    },
    zoomIn: () => {
      zoom(ZOOM_STEP);
    },
    zoomOut: () => {
      zoom(1 / ZOOM_STEP);
    },
    plotHandlers,
    overviewHandlers,
    onKeyDown,
  };
}

export type Timeline = ReturnType<typeof useTimeline>;
