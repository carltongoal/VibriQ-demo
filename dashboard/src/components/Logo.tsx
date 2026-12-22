/** Two extremes of a swaying column that share a fixed base. Together they form the V. */
export function Logo({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} fill="currentColor" aria-hidden="true">
      <path d="M11.4 25C11.4 16.5 8.4 9.5 2.5 4h5.9c5.2 5.5 8 12.5 8 21Z" />
      <path d="M20.6 25c0-8.5 3-15.5 8.9-21H26c-5.2 5.5-8 12.5-8 21Z" />
      <path d="M6 27h20v2.6H6Z" />
    </svg>
  );
}
