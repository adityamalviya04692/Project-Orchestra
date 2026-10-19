import { describe, expect, it } from 'vitest';
import { describe as describeCron, nextTick, parseCron, prevTick } from './cron';
import { diagnose } from './doctor';
import { Engine } from './engine';
import { toAirflow } from './export';
import { parseDag } from './parse';
import { EVENTS, LAKEHOUSE, SAMPLES } from './samples';
import { fmt, parseDate } from './time';

const dag = (src: string) => {
  const r = parseDag(src);
  if (!r.dag) throw new Error(r.errors.join('; '));
  return r.dag;
};
const tiny = (extra = '', tasks = '') =>
  dag(`id: tiny
schedule: "0 2 * * *"
start_date: 2026-10-01
catchup: true
max_active_runs: 1
default_args: { retries: 0, retry_delay: 5, retry_exponential: true, timeout: 60 }
${extra}
tasks:
${tasks || `  - { id: a, operator: extract, duration: [5, 5] }
  - { id: b, operator: spark, upstream: [a], duration: [10, 10] }`}
`);

describe('cron', () => {
  it('finds next and previous ticks', () => {
    const c = parseCron('0 2 * * *');
    expect(fmt(nextTick(c, parseDate('2026-10-01T03:00')))).toBe('2026-10-02 02:00');
    expect(fmt(prevTick(c, parseDate('2026-10-01T03:00')))).toBe('2026-10-01 02:00');
    expect(fmt(nextTick(parseCron('*/15 * * * *'), parseDate('2026-10-01T10:07')))).toBe('2026-10-01 10:15');
    expect(fmt(nextTick(parseCron('0 4 * * 1'), parseDate('2026-10-01T00:00')))).toBe('2026-10-05 04:00'); // a Monday
  });
  it('describes and rejects schedules', () => {
    expect(describeCron('0 2 * * *')).toBe('daily at 02:00 UTC');
    expect(describeCron('@hourly')).toBe('hourly');
    expect(() => parseCron('61 * * * *')).toThrow();
    expect(() => parseCron('0 2 * *')).toThrow();
  });
});

describe('parsing', () => {
  it('parses every sample', () => {
    for (const s of SAMPLES) expect(parseDag(s).errors).toEqual([]);
  });
  it('reports cycles, unknown upstreams and bad operators', () => {
    const errs = parseDag(`id: bad
tasks:
  - { id: a, operator: spark, upstream: [c] }
  - { id: c, operator: spark, upstream: [a] }
  - { id: d, operator: magic, upstream: [nope] }
`).errors.join('\n');
    expect(errs).toMatch(/Cycle detected/);
    expect(errs).toMatch(/"nope" is not a task/);
    expect(errs).toMatch(/"magic" is not one of/);
  });
});

describe('scheduling', () => {
  it('catches up one run per closed interval, respecting max_active_runs', () => {
    const e = new Engine(parseDate('2026-10-05T01:00'));
    e.setDag(tiny());
    e.tick(1);
    // Intervals starting 10-01, 10-02, 10-03 have closed (10-04 closes at 10-05 02:00).
    expect(e.runs.map((r) => fmt(r.logical).slice(0, 10))).toEqual(['2026-10-01', '2026-10-02', '2026-10-03']);
    expect(e.runs.filter((r) => r.state === 'running')).toHaveLength(1);
    e.runUntilIdle();
    expect(e.runs.every((r) => r.state === 'success')).toBe(true);
    // Runs never overlapped: each started after the previous ended.
    for (let i = 1; i < 3; i++) expect(e.runs[i].start!).toBeGreaterThanOrEqual(e.runs[i - 1].end!);
  });
  it('without catch-up only schedules the latest interval', () => {
    const e = new Engine(parseDate('2026-10-05T01:00'));
    e.setDag(dag(EVENTS));
    e.tick(1);
    expect(e.runs).toHaveLength(1);
    expect(fmt(e.runs[0].logical)).toBe('2026-10-05 00:00');
  });
});

describe('retries and trigger rules', () => {
  it('retries with exponential backoff, then fails and blocks downstream', () => {
    const e = new Engine(parseDate('2026-10-02T01:59'));
    e.setDag(tiny('', `  - { id: a, operator: extract, duration: [4, 4], fail_rate: 1, retries: 2 }
  - { id: b, operator: spark, upstream: [a], duration: [3, 3] }
  - { id: report, operator: notify, upstream: [b], duration: [1, 1], trigger_rule: all_done }`));
    e.runUntilIdle();
    const r = e.runs[0];
    const a = r.tasks.a;
    expect(a.attempts).toHaveLength(3);
    const gaps = a.attempts.slice(1).map((x, i) => x.start - a.attempts[i].end!);
    expect(gaps).toEqual([5, 10]); // 5, then 10 minutes
    expect(a.state).toBe('failed');
    expect(r.tasks.b.state).toBe('upstream_failed');
    expect(r.tasks.report.state).toBe('success'); // all_done still reports
    expect(r.state).toBe('failed');
  });
  it('skips one_failed tasks when everything passed', () => {
    const e = new Engine(parseDate('2026-10-05T00:59'));
    e.setDag(dag(EVENTS.replace('fail_rate: 0.05', 'fail_rate: 0')));
    e.runUntilIdle();
    expect(e.runs[0].tasks.on_failure_page.state).toBe('skipped');
    expect(e.runs[0].state).toBe('success');
  });
  it('times out long attempts', () => {
    const e = new Engine(parseDate('2026-10-02T01:59'));
    e.setDag(tiny('', `  - { id: slow, operator: spark, duration: [90, 90], timeout: 20 }`));
    e.runUntilIdle();
    const at = e.runs[0].tasks.slow.attempts[0];
    expect(at.reason).toBe('timeout');
    expect(at.end! - at.start).toBe(20);
  });
});

describe('operator actions', () => {
  it('backfill is idempotent and can re-run failures', () => {
    const e = new Engine(parseDate('2026-10-01T00:00'));
    e.setDag(tiny());
    e.setPaused('tiny', true);
    const first = e.backfill('tiny', parseDate('2026-09-01'), parseDate('2026-09-05'));
    expect(first).toEqual({ created: 5, skipped: 0, cleared: 0 });
    e.runUntilIdle();
    expect(e.backfill('tiny', parseDate('2026-09-01'), parseDate('2026-09-07'))).toEqual({ created: 2, skipped: 5, cleared: 0 });
  });
  it('clear re-runs a task and its downstream; injected failures fail the next attempt', () => {
    const e = new Engine(parseDate('2026-10-02T01:59'));
    e.setDag(tiny());
    e.injectNext('tiny', 'a');
    e.runUntilIdle();
    const r = e.runs[0];
    expect(r.state).toBe('failed');
    e.clearTask(r.id, 'a');
    e.runUntilIdle();
    expect(r.state).toBe('success');
    expect(r.tasks.a.attempts).toHaveLength(2);
  });
  it('pools serialise tasks', () => {
    const e = new Engine(parseDate('2026-10-02T01:59'));
    e.setDag(tiny('pools: { db: 1 }', `  - { id: x, operator: load, duration: [10, 10], pool: db }
  - { id: y, operator: load, duration: [10, 10], pool: db }`));
    e.runUntilIdle();
    const [x, y] = [e.runs[0].tasks.x.attempts[0], e.runs[0].tasks.y.attempts[0]];
    expect(Math.max(x.start, y.start)).toBeGreaterThanOrEqual(Math.min(x.end!, y.end!));
  });
  it('is deterministic', () => {
    const run = () => {
      const e = new Engine(parseDate('2026-10-06T01:45'));
      e.setDag(dag(LAKEHOUSE));
      e.tick(3 * 1440);
      return e.runs.map((r) => `${r.state}:${Object.values(r.tasks).map((t) => t.attempts.length).join('')}`).join('|');
    };
    expect(run()).toBe(run());
  });
});

describe('doctor and export', () => {
  it('names the root cause and the blast radius', () => {
    const e = new Engine(parseDate('2026-10-02T01:59'));
    e.setDag(dag(LAKEHOUSE));
    e.injectNext('lakehouse_daily', 'quality_gate');
    e.runUntilIdle();
    const r = e.runs.find((x) => x.state === 'failed')!;
    const d = diagnose(r, e.runs);
    expect(d.rootCauses[0].task).toBe('quality_gate');
    expect(d.rootCauses[0].blast).toEqual(['dbt_gold_star_schema', 'refresh_powerbi']);
    expect(d.findings[0].detail).toMatch(/Retrying will not fix data/);
    expect(d.criticalPath.tasks.length).toBeGreaterThan(2);
  });
  it('exports a valid-looking Airflow DAG', () => {
    const py = toAirflow(dag(LAKEHOUSE));
    expect(py).toContain('schedule="0 2 * * *"');
    expect(py).toContain('[silver_engine_events, silver_maintenance] >> engine_history_join');
    expect(py).toContain('trigger_rule="all_done"');
    expect(py).toContain('pool="warehouse"');
    expect(py).toContain('"retry_exponential_backoff": True');
  });
});
