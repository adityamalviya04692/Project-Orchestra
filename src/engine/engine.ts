import { nextTick, parseCron, prevTick, type Cron } from './cron';
import { endLog, startLog } from './logs';
import { downstreamOf } from './parse';
import { between, rand } from './rng';
import { dur, fmt, fmtDay } from './time';
import { TERMINAL, type Attempt, type DagRun, type DagSpec, type EngineEvent, type RunKind, type TaskInstance, type TaskSpec } from './types';

/* The scheduler. One call to step() advances the simulated clock by a minute and does what
   a real orchestrator does on each heartbeat:
     1. create DAG runs whose data interval has closed (catch-up aware, one per logical date)
     2. activate queued runs up to max_active_runs
     3. finish running task attempts; failed ones retry with (exponential) backoff
     4. move tasks whose upstream is settled to queued / upstream_failed / skipped (trigger rules)
     5. start queued tasks within global parallelism and per-pool slots
     6. flag SLA misses and close finished runs
   Outcomes are seeded per (dag, logical date, task, try), so every scenario is replayable. */

interface DagState {
  spec: DagSpec;
  cron: Cron;
  /** Logical date of the latest scheduled run, and when the next one is due. */
  cursor?: number;
  nextLogical?: number;
  nextDue?: number;
}

export interface BackfillResult {
  created: number;
  skipped: number;
  cleared: number;
}

const MAX_EVENTS = 500;

export class Engine {
  clock: number;
  parallelism = 8;
  runs: DagRun[] = [];
  events: EngineEvent[] = [];
  paused = new Set<string>();
  /** Bumped on every change, for UI subscriptions. */
  version = 0;
  private dags = new Map<string, DagState>();
  private chaos = new Set<string>();
  private seq = 0;
  private listeners = new Set<() => void>();

  constructor(start: number) {
    this.clock = start;
  }

  /* ---------- DAG registry ---------- */

  setDag(spec: DagSpec) {
    const prev = this.dags.get(spec.id);
    const cron = parseCron(spec.schedule);
    const scheduleChanged = !prev || prev.spec.schedule !== spec.schedule || prev.spec.start_date !== spec.start_date || prev.spec.catchup !== spec.catchup;
    this.dags.set(spec.id, { spec, cron, cursor: scheduleChanged ? undefined : prev?.cursor });
    if (prev) this.log('info', spec.id, `DAG definition updated (${spec.tasks.length} tasks); running DAG runs keep their snapshot`);
    this.changed();
  }

  removeDag(id: string) {
    this.dags.delete(id);
    this.changed();
  }

  dagList(): DagSpec[] {
    return [...this.dags.values()].map((d) => d.spec);
  }

  dag(id: string): DagSpec | undefined {
    return this.dags.get(id)?.spec;
  }

  /** When the next scheduled run of a DAG will be created. */
  nextRun(id: string): { logical: number; due: number } | undefined {
    const d = this.dags.get(id);
    if (!d) return undefined;
    this.plan(d);
    return d.nextLogical != null && d.nextDue != null ? { logical: d.nextLogical, due: d.nextDue } : undefined;
  }

  /* ---------- clock ---------- */

  tick(minutes: number) {
    for (let i = 0; i < minutes; i++) this.step();
    this.changed();
  }

  /** Runs until nothing is queued or running (or the limit), for tests and "fast-forward". */
  runUntilIdle(limit = 7 * 1440) {
    for (let i = 0; i < limit; i++) {
      this.step();
      if (!this.runs.some((r) => r.state === 'running' || r.state === 'queued')) break;
    }
    this.changed();
  }

  step() {
    this.clock++;
    for (const d of this.dags.values()) if (!this.paused.has(d.spec.id)) this.schedule(d);
    this.activate();
    const live = this.runs.filter((r) => r.state === 'running');
    for (const r of live) this.finishAttempts(r);
    for (const r of live) this.evaluate(r);
    this.startQueued(live);
    for (const r of live) this.checkSla(r);
    for (const r of live) this.closeIfDone(r);
  }

  /* ---------- 1. scheduling ---------- */

  private plan(d: DagState) {
    if (d.nextDue != null) return;
    const { spec, cron } = d;
    let L: number;
    if (d.cursor != null) L = nextTick(cron, d.cursor);
    else if (spec.catchup) L = nextTick(cron, spec.start_date - 1);
    else {
      // No catch-up: only the most recent complete interval (or the first one, if none closed yet).
      const end = prevTick(cron, this.clock);
      const latest = prevTick(cron, end - 1);
      L = latest >= spec.start_date ? latest : nextTick(cron, spec.start_date - 1);
    }
    d.nextLogical = L;
    d.nextDue = nextTick(cron, L);
  }

  private schedule(d: DagState) {
    this.plan(d);
    for (let guard = 0; guard < 400 && d.nextDue! <= this.clock; guard++) {
      const L = d.nextLogical!;
      if (!this.runs.some((r) => r.dagId === d.spec.id && r.logical === L && r.kind !== 'manual')) this.createRun(d.spec, L, d.nextDue!, 'scheduled');
      d.cursor = L;
      d.nextLogical = d.nextDue;
      d.nextDue = nextTick(d.cron, d.nextDue!);
    }
  }

  private createRun(spec: DagSpec, logical: number, intervalEnd: number, kind: RunKind): DagRun {
    const tasks: Record<string, TaskInstance> = {};
    for (const t of spec.tasks) tasks[t.id] = { taskId: t.id, state: 'none', tries: 0, attempts: [] };
    const run: DagRun = {
      id: `${kind}__${fmt(logical).replace(' ', 'T')}${kind === 'manual' ? `_${++this.seq}` : ''}`,
      dagId: spec.id,
      dag: spec,
      logical,
      intervalEnd,
      kind,
      state: 'queued',
      created: this.clock,
      tasks,
    };
    this.runs.push(run);
    this.log('info', spec.id, `${kind === 'scheduled' ? 'Scheduled' : kind === 'backfill' ? 'Backfill' : 'Manual'} run created for ${fmtDay(logical)}`, run.id);
    return run;
  }

  /* ---------- 2. activation ---------- */

  private activate() {
    const byDag = new Map<string, DagRun[]>();
    for (const r of this.runs) if (r.state === 'queued' || r.state === 'running') byDag.set(r.dagId, [...(byDag.get(r.dagId) ?? []), r]);
    for (const [dagId, runs] of byDag) {
      const max = this.dags.get(dagId)?.spec.max_active_runs ?? runs[0].dag.max_active_runs;
      let active = runs.filter((r) => r.state === 'running').length;
      for (const r of runs.filter((x) => x.state === 'queued').sort((a, b) => a.logical - b.logical)) {
        if (active >= max) break;
        r.state = 'running';
        r.start ??= this.clock;
        active++;
        this.log('info', dagId, `Run ${fmtDay(r.logical)} started`, r.id);
      }
    }
  }

  /* ---------- 3. attempts ---------- */

  private spec(r: DagRun, id: string): TaskSpec {
    return r.dag.tasks.find((t) => t.id === id)!;
  }

  private finishAttempts(r: DagRun) {
    for (const ti of Object.values(r.tasks)) {
      const a = ti.attempts.at(-1);
      if (ti.state !== 'running' || !a || a.plannedEnd > this.clock) continue;
      const failed = a.reason != null;
      this.endAttempt(r, ti, a, !failed);
    }
  }

  private endAttempt(r: DagRun, ti: TaskInstance, a: Attempt, ok: boolean) {
    const t = this.spec(r, ti.taskId);
    a.end = this.clock;
    a.state = ok ? 'success' : 'failed';
    a.log.push(...endLog(t, ok, a.reason, this.clock, this.key(r, ti) + 'end'));
    if (ok) {
      ti.state = 'success';
      return;
    }
    const retries = t.retries ?? r.dag.default_args.retries;
    const used = ti.tries - (ti.base ?? 0);
    if (used <= retries) {
      const { retry_delay, retry_exponential } = r.dag.default_args;
      const wait = retry_exponential ? retry_delay * 2 ** (used - 1) : retry_delay;
      ti.state = 'up_for_retry';
      ti.retryAt = this.clock + wait;
      a.log.push(`[${fmt(this.clock)}] INFO  Marking task as UP_FOR_RETRY; retry ${used} of ${retries} in ${dur(wait)}`);
      this.log('warn', r.dagId, `${ti.taskId} failed (${label(a.reason)}), retry ${used}/${retries} in ${dur(wait)}`, r.id, ti.taskId);
    } else {
      ti.state = 'failed';
      this.log('error', r.dagId, `${ti.taskId} failed after ${used} ${used === 1 ? 'try' : 'tries'}: ${label(a.reason)}`, r.id, ti.taskId);
    }
  }

  private key(r: DagRun, ti: TaskInstance) {
    return `${r.dagId}|${r.logical}|${ti.taskId}|${ti.tries}`;
  }

  /* ---------- 4. dependencies and trigger rules ---------- */

  private evaluate(r: DagRun) {
    for (const id of r.dag.order) {
      const ti = r.tasks[id];
      if (ti.state === 'up_for_retry' && ti.retryAt! <= this.clock) {
        ti.state = 'queued';
        ti.queuedAt = this.clock;
        continue;
      }
      if (ti.state !== 'none') continue;
      const t = this.spec(r, id);
      const up = t.upstream.map((u) => r.tasks[u].state);
      const done = up.every((s) => TERMINAL.includes(s));
      const anyFailed = up.some((s) => s === 'failed' || s === 'upstream_failed');
      let next: TaskInstance['state'] | null = null;
      switch (t.trigger_rule) {
        case 'all_success':
          if (anyFailed) next = 'upstream_failed';
          else if (up.every((s) => s === 'success' || s === 'skipped')) next = 'queued';
          break;
        case 'none_failed':
          if (anyFailed) next = 'upstream_failed';
          else if (done) next = 'queued';
          break;
        case 'all_done':
          if (done) next = 'queued';
          break;
        case 'one_failed':
          if (up.some((s) => s === 'failed')) next = 'queued';
          else if (done) next = 'skipped';
          break;
      }
      if (!next) continue;
      ti.state = next;
      if (next === 'queued') ti.queuedAt = this.clock;
    }
  }

  /* ---------- 5. starting tasks ---------- */

  private startQueued(live: DagRun[]) {
    let running = 0;
    const pools = new Map<string, number>();
    for (const r of live)
      for (const ti of Object.values(r.tasks))
        if (ti.state === 'running') {
          running++;
          const p = this.spec(r, ti.taskId).pool;
          if (p) pools.set(p, (pools.get(p) ?? 0) + 1);
        }
    const queue = live
      .flatMap((r) => Object.values(r.tasks).filter((ti) => ti.state === 'queued').map((ti) => ({ r, ti })))
      .sort((a, b) => a.ti.queuedAt! - b.ti.queuedAt! || a.r.logical - b.r.logical || a.r.dag.layer[a.ti.taskId] - b.r.dag.layer[b.ti.taskId]);
    for (const { r, ti } of queue) {
      if (running >= this.parallelism) break;
      const t = this.spec(r, ti.taskId);
      if (t.pool) {
        const used = pools.get(t.pool) ?? 0;
        if (used >= (r.dag.pools[t.pool] ?? 1)) continue;
        pools.set(t.pool, used + 1);
      }
      this.startAttempt(r, ti, t);
      running++;
    }
  }

  private startAttempt(r: DagRun, ti: TaskInstance, t: TaskSpec) {
    ti.tries++;
    const key = this.key(r, ti);
    const length = between(key + 'd', t.duration[0], t.duration[1]);
    const timeout = t.timeout ?? r.dag.default_args.timeout;
    const chaosKey = `${r.dagId}.${t.id}`;
    const forced = ti.forceFail || this.chaos.delete(chaosKey);
    ti.forceFail = false;
    let reason = forced || rand(key + 'f') < t.fail_rate ? t.failure ?? 'timeout' : undefined;
    let plannedEnd = this.clock + length;
    if (length > timeout || reason === 'timeout') {
      reason = 'timeout';
      plannedEnd = this.clock + Math.min(length, timeout);
    } else if (reason) {
      plannedEnd = this.clock + Math.max(1, Math.round(length * (0.35 + 0.5 * rand(key + 'p'))));
    }
    ti.state = 'running';
    ti.retryAt = undefined;
    ti.attempts.push({ try: ti.tries, start: this.clock, plannedEnd, state: 'running', reason, log: startLog(t, r.logical, ti.tries, this.clock, key) });
  }

  /* ---------- 6. SLAs and completion ---------- */

  private checkSla(r: DagRun) {
    for (const ti of Object.values(r.tasks)) {
      if (ti.slaMissed || ti.state === 'success' || ti.state === 'skipped') continue;
      const sla = this.spec(r, ti.taskId).sla ?? r.dag.default_args.sla;
      if (sla != null && r.start != null && this.clock - r.start > sla) {
        ti.slaMissed = true;
        this.log('warn', r.dagId, `SLA miss: ${ti.taskId} not done ${dur(sla)} after the run started`, r.id, ti.taskId);
      }
    }
  }

  private closeIfDone(r: DagRun) {
    const states = Object.values(r.tasks).map((t) => t.state);
    if (!states.every((s) => TERMINAL.includes(s))) return;
    const failed = states.some((s) => s === 'failed' || s === 'upstream_failed');
    r.state = failed ? 'failed' : 'success';
    r.end = this.clock;
    const took = dur(r.end - (r.start ?? r.created));
    if (failed) this.log('error', r.dagId, `Run ${fmtDay(r.logical)} failed after ${took}`, r.id);
    else this.log('success', r.dagId, `Run ${fmtDay(r.logical)} succeeded in ${took}`, r.id);
  }

  /* ---------- operator actions ---------- */

  trigger(dagId: string): DagRun | undefined {
    const spec = this.dag(dagId);
    if (!spec) return undefined;
    const r = this.createRun(spec, this.clock, this.clock, 'manual');
    this.changed();
    return r;
  }

  /** One run per logical date in [from, to]. Idempotent: successful dates are skipped,
      failed ones are cleared and re-run only when asked. */
  backfill(dagId: string, from: number, to: number, rerunFailed = false): BackfillResult {
    const d = this.dags.get(dagId);
    const res: BackfillResult = { created: 0, skipped: 0, cleared: 0 };
    if (!d) return res;
    // A date without a time means the whole day.
    const until = to % 1440 === 0 ? to + 1439 : to;
    let L = nextTick(d.cron, from - 1);
    for (let guard = 0; L <= until && guard < 400; guard++) {
      const end = nextTick(d.cron, L);
      const existing = this.runs.find((r) => r.dagId === dagId && r.logical === L && r.kind !== 'manual');
      if (!existing) {
        this.createRun(d.spec, L, end, 'backfill');
        res.created++;
      } else if (existing.state === 'failed' && rerunFailed) {
        this.clearRun(existing.id, true, false);
        res.cleared++;
      } else res.skipped++;
      L = end;
    }
    this.log('info', dagId, `Backfill ${fmtDay(from)} → ${fmtDay(to)}: ${res.created} created, ${res.cleared} re-run, ${res.skipped} skipped (already done)`);
    this.changed();
    return res;
  }

  run(id: string) {
    return this.runs.find((r) => r.id === id);
  }

  /** Clears a task (and, by default, everything downstream) so it runs again. */
  clearTask(runId: string, taskId: string, downstream = true) {
    const r = this.run(runId);
    if (!r) return;
    const ids = [taskId, ...(downstream ? downstreamOf(r.dag, taskId) : [])];
    for (const id of ids) this.reset(r.tasks[id]);
    this.reopen(r);
    this.log('info', r.dagId, `Cleared ${taskId}${ids.length > 1 ? ` and ${ids.length - 1} downstream` : ''}`, r.id, taskId);
    this.changed();
  }

  /** Clears the failed tasks of a run (or all of them). */
  clearRun(runId: string, onlyFailed = true, announce = true) {
    const r = this.run(runId);
    if (!r) return;
    for (const ti of Object.values(r.tasks)) if (!onlyFailed || ti.state === 'failed' || ti.state === 'upstream_failed') this.reset(ti);
    this.reopen(r);
    if (announce) this.log('info', r.dagId, `Cleared ${onlyFailed ? 'failed tasks of' : ''} run ${fmtDay(r.logical)}`, r.id);
    this.changed();
  }

  markSuccess(runId: string, taskId: string) {
    const r = this.run(runId);
    const ti = r?.tasks[taskId];
    if (!r || !ti) return;
    const a = ti.attempts.at(-1);
    if (ti.state === 'running' && a) {
      a.end = this.clock;
      a.state = 'success';
      a.log.push(`[${fmt(this.clock)}] WARN  Marked success by operator`);
    }
    ti.state = 'success';
    for (const id of downstreamOf(r.dag, taskId)) if (r.tasks[id].state === 'upstream_failed') this.reset(r.tasks[id]);
    this.reopen(r);
    this.log('info', r.dagId, `${taskId} marked success manually`, r.id, taskId);
    this.changed();
  }

  /** Chaos: fail the running attempt now, or the next attempt of this task. */
  injectFailure(runId: string, taskId: string) {
    const r = this.run(runId);
    const ti = r?.tasks[taskId];
    if (!r || !ti) return;
    const a = ti.attempts.at(-1);
    if (ti.state === 'running' && a) {
      a.reason = this.spec(r, taskId).failure ?? 'timeout';
      a.plannedEnd = this.clock;
      this.endAttempt(r, ti, a, false);
    } else ti.forceFail = true;
    this.log('warn', r.dagId, `Failure injected into ${taskId}`, r.id, taskId);
    this.changed();
  }

  /** Chaos for the future: the next attempt of this task in any run fails. */
  injectNext(dagId: string, taskId: string) {
    this.chaos.add(`${dagId}.${taskId}`);
    this.log('warn', dagId, `The next attempt of ${taskId} will fail (chaos test)`);
    this.changed();
  }

  setPaused(dagId: string, paused: boolean) {
    if (paused) this.paused.add(dagId);
    else this.paused.delete(dagId);
    this.log('info', dagId, paused ? 'DAG paused: no new scheduled runs' : 'DAG unpaused');
    this.changed();
  }

  private reset(ti: TaskInstance) {
    ti.state = 'none';
    ti.retryAt = undefined;
    ti.slaMissed = false;
    ti.base = ti.tries;
  }

  private reopen(r: DagRun) {
    if (r.state === 'success' || r.state === 'failed') {
      r.state = 'queued';
      r.end = undefined;
    }
  }

  /* ---------- events & subscriptions ---------- */

  private log(level: EngineEvent['level'], dagId: string, text: string, runId?: string, taskId?: string) {
    this.events.push({ id: ++this.seq, at: this.clock, level, dagId, runId, taskId, text });
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getVersion = () => this.version;

  private changed() {
    this.version++;
    this.listeners.forEach((fn) => fn());
  }
}

export const label = (k?: string) =>
  ({ oom_skew: 'executor out of memory (skewed join)', timeout: 'timed out', connection: 'source unreachable', data_quality: 'data quality check failed', schema_drift: 'schema drift', deadlock: 'database deadlock', missing_file: 'input never arrived', test_failure: 'dbt test failed' })[k ?? ''] ?? 'error';
