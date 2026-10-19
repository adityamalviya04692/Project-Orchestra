import type { Operator } from '../engine/types';

/* Small glyphs per operator type. */
const PATHS: Record<Operator, string> = {
  sensor: 'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 11a1 1 0 1 0 1 1',
  extract: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zm0 0v12c0 1.7 3.6 3 8 3m8-15v5M17 15l3 3-3 3M14 18h6',
  spark: 'M13 2 4 14h7l-1 8 9-12h-7z',
  dbt: 'M4 7l8-4 8 4-8 4zM4 12l8 4 8-4M4 17l8 4 8-4',
  check: 'M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6zm-4 10l3 3 5-6',
  load: 'M4 20h16M7 16V9m5 7V5m5 11v-4',
  notify: 'M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7m4 11a2 2 0 0 0 4 0',
  python: 'M8 9l-4 3 4 3m8-6 4 3-4 3M14 5l-4 14',
};

export default function OpIcon({ op, size = 16 }: { op: Operator; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[op]} />
    </svg>
  );
}
