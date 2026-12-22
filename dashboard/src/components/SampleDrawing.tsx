import type { ReactNode } from 'react';

export type Structure = 'tower' | 'footbridge' | 'pavilion' | 'warehouse';

/** A gridded rectangle: outline, floor lines and lighter bay lines. */
function Frame({
  x,
  y,
  w,
  h,
  bays,
  floors,
}: Record<'x' | 'y' | 'w' | 'h' | 'bays' | 'floors', number>) {
  const inner = (count: number) => Array.from({ length: count - 1 }, (_, i) => (i + 1) / count);
  return (
    <>
      <path
        className="line-fine"
        d={inner(bays)
          .map((f) => `M${x + w * f} ${y}v${h}`)
          .join('')}
      />
      <path
        className="line"
        d={inner(floors)
          .map((f) => `M${x} ${y + h * f}h${w}`)
          .join('')}
      />
      <rect className="line-edge" x={x} y={y} width={w} height={h} />
    </>
  );
}

const DRAWINGS: Record<Structure, ReactNode> = {
  tower: (
    <>
      <Frame x={96} y={12} w={52} h={104} bays={6} floors={13} />
      <Frame x={70} y={116} w={124} h={16} bays={14} floors={1} />
      <path className="line-axis" d="M122 2v146" />
    </>
  ),
  footbridge: (
    <>
      <path className="line-edge" d="M14 84h232v7H14ZM70 91v41M76 91v41M184 91v41M190 91v41" />
      <path className="line" d="M14 68h232M14 68v16M246 68v16" />
      <path
        className="line-fine"
        d={Array.from({ length: 28 }, (_, i) => `M${22 + i * 8} 68v16`).join('')}
      />
      <path
        className="line"
        d="M20 91c30 0 46 13 53 27 17-20 37-27 57-27s40 7 57 27c7-14 23-27 53-27"
      />
      <path className="line-axis" d="M130 54v94" />
    </>
  ),
  pavilion: (
    <>
      <Frame x={64} y={84} w={132} h={48} bays={12} floors={1} />
      <path className="line-edge" d="M46 84v-8l84-15 84 15v8Z" />
      <path className="line-axis" d="M130 48v100" />
    </>
  ),
  warehouse: (
    <>
      <Frame x={54} y={68} w={84} h={64} bays={8} floors={5} />
      <Frame x={138} y={34} w={64} h={98} bays={6} floors={8} />
      <path className="line-axis" d="M138 22v126" />
    </>
  ),
};

/**
 * An elevation of an invented structure. Only sample sites have one, because the API holds no
 * geometry and a stock drawing would misrepresent a real site.
 */
export function SampleDrawing({ structure }: { structure: Structure }) {
  return (
    <svg
      className="drawing"
      viewBox="0 0 260 150"
      role="img"
      aria-label={`Drawing of an invented ${structure}`}
    >
      {DRAWINGS[structure]}
      <path className="line-ground" d="M4 132h252" />
      <path
        className="line-fine"
        d={Array.from({ length: 31 }, (_, i) => `M${10 + i * 8} 132l-6 7`).join('')}
      />
    </svg>
  );
}
