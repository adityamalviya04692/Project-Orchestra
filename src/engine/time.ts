/* Minute-resolution UTC time helpers. */

export const MIN = 1;
export const HOUR = 60;
export const DAY = 1440;

export const fromDate = (d: Date) => Math.floor(d.getTime() / 60000);
export const toDate = (m: number) => new Date(m * 60000);
export const parseDate = (s: string) => fromDate(new Date(/T/.test(s) ? (s.endsWith('Z') ? s : `${s}Z`) : `${s}T00:00:00Z`));

const pad = (n: number) => String(n).padStart(2, '0');
export function fmt(m: number, withDate = true): string {
  const d = toDate(m);
  const t = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  return withDate ? `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${t}` : t;
}
export const fmtDay = (m: number) => fmt(m).slice(0, 10);
export const fmtShortDay = (m: number) => toDate(m).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function dur(minutes: number): string {
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m ? `${h}h ${m}m` : `${h}h`;
}
