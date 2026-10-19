import { toDate } from './time';

/* A compact cron implementation (minute hour day-of-month month day-of-week), plus the
   @hourly / @daily / @weekly / @monthly presets. Supports *, n, a-b, a,b and step values. */

const PRESETS: Record<string, string> = {
  '@hourly': '0 * * * *',
  '@daily': '0 0 * * *',
  '@weekly': '0 0 * * 0',
  '@monthly': '0 0 1 * *',
};
const RANGES: [number, number][] = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 6]];

export interface Cron {
  expr: string;
  sets: Set<number>[];
  /** day-of-month and day-of-week were both restricted (cron then ORs them). */
  domOrDow: boolean;
}

function field(src: string, [lo, hi]: [number, number]): Set<number> {
  const out = new Set<number>();
  for (const part of src.split(',')) {
    const [range, stepS] = part.split('/');
    const step = stepS ? Number(stepS) : 1;
    let a = lo;
    let b = hi;
    if (range !== '*') {
      const m = range.split('-').map(Number);
      a = m[0];
      b = m.length > 1 ? m[1] : stepS ? hi : m[0];
    }
    if (![a, b, step].every(Number.isInteger) || a < lo || b > hi || a > b || step < 1) throw new Error(`invalid cron field "${src}"`);
    for (let v = a; v <= b; v += step) out.add(v);
  }
  return out;
}

export function parseCron(schedule: string): Cron {
  const expr = PRESETS[schedule.trim()] ?? schedule.trim();
  const parts = expr.split(/\s+/);
  if (parts.length !== 5) throw new Error(`schedule "${schedule}" needs 5 cron fields or a preset like @daily`);
  const sets = parts.map((p, i) => field(p, RANGES[i]));
  return { expr, sets, domOrDow: parts[2] !== '*' && parts[4] !== '*' };
}

function matchesDay(c: Cron, d: Date): boolean {
  const dom = c.sets[2].has(d.getUTCDate());
  const dow = c.sets[4].has(d.getUTCDay());
  return c.sets[3].has(d.getUTCMonth() + 1) && (c.domOrDow ? dom || dow : dom && dow);
}

/** The first matching minute strictly after `after`. */
export function nextTick(c: Cron, after: number): number {
  let t = after + 1;
  for (let guard = 0; guard < 400 * 24 * 60; ) {
    const d = toDate(t);
    if (!matchesDay(c, d)) {
      t += 1440 - (d.getUTCHours() * 60 + d.getUTCMinutes()); // jump to next midnight
      guard += 1440;
      continue;
    }
    if (!c.sets[1].has(d.getUTCHours())) {
      t += 60 - d.getUTCMinutes();
      guard += 60;
      continue;
    }
    if (c.sets[0].has(d.getUTCMinutes())) return t;
    t++;
    guard++;
  }
  throw new Error(`schedule ${c.expr} never fires`);
}

/** The latest matching minute at or before `at`. */
export function prevTick(c: Cron, at: number): number {
  // Step back a day at a time until a tick exists in the window, then walk forward.
  for (let back = 1; back < 400; back++) {
    let t = nextTick(c, at - back * 1440 - 1);
    if (t > at) continue;
    let last = t;
    while ((t = nextTick(c, t)) <= at) last = t;
    return last;
  }
  throw new Error(`schedule ${c.expr} never fires`);
}

/** Plain-English description, for the UI. */
export function describe(schedule: string): string {
  const c = parseCron(schedule);
  const [mi, h, dom, mon, dow] = c.expr.split(/\s+/);
  const at = (hh: string, mm: string) => `${hh.padStart(2, '0')}:${mm.padStart(2, '0')} UTC`;
  if (h === '*' && dom === '*' && mon === '*' && dow === '*') return mi.startsWith('*/') ? `every ${mi.slice(2)} minutes` : mi === '0' ? 'hourly' : `hourly at :${mi.padStart(2, '0')}`;
  if (/^\d+$/.test(h) && /^\d+$/.test(mi) && dom === '*' && mon === '*') {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    if (dow === '*') return `daily at ${at(h, mi)}`;
    return `${[...c.sets[4]].map((d) => days[d]).join(', ')} at ${at(h, mi)}`;
  }
  if (/^\d+$/.test(dom) && dow === '*') return `monthly on day ${dom} at ${at(h, mi)}`;
  return c.expr;
}
