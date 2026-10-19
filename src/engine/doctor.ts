import { label } from './engine';
import { downstreamOf } from './parse';
import { dur, fmtDay } from './time';
import type { DagRun, DagSpec, FailureKind } from './types';

/* The run doctor: reads a run (and the DAG's history) the way an on-call engineer would:
   root cause vs blast radius, transient vs deterministic, what to change in the DAG. */

export interface TaskHealth {
  id: string;
  runs: number;
  failRate: number;
  /** Share of runs that needed a retry and then passed. */
  flakyRate: number;
  avg: number;
  p95: number;
  timeout: number;
}

export interface Diagnosis {
  headline: string;
  rootCauses: { task: string; reason: FailureKind | undefined; tries: number; blast: string[] }[];
  findings: { level: 'error' | 'warn' | 'info'; title: string; detail: string }[];
  criticalPath: { tasks: string[]; minutes: number };
}

const ADVICE: Record<FailureKind, string> = {
  oom_skew: 'A few hot keys sent most of the join to one task. Enable AQE skew-join handling (spark.sql.adaptive.skewJoin.enabled) or salt the hot keys; retries alone only work when the skew happens to be milder.',
  timeout: 'The task outgrew its execution_timeout. Raise the timeout to ~1.5× the p95 duration, or split the work by partition.',
  connection: 'The source was unreachable: a transient error. Keep retries with exponential backoff, and add jitter so parallel tasks do not retry in lockstep.',
  data_quality: 'A quality gate blocked bad data. Retrying will not fix data: quarantine failing rows, alert the source owner, and re-run once the upstream is corrected.',
  schema_drift: 'The source schema changed. Add schema evolution (mergeSchema) for additive changes, or a contract check that fails fast with the column diff.',
  deadlock: 'Concurrent writers collided. Serialise loads to this table with a pool of 1, or switch to MERGE into a staging table.',
  missing_file: 'The upstream drop never arrived. Check the producer, and set the sensor to mode=reschedule so it does not hold a worker slot while waiting.',
  test_failure: 'A dbt test caught duplicates or broken relationships. Fix the model’s grain (dedupe on the business key) before re-running; this is deterministic.',
};
const TRANSIENT: FailureKind[] = ['connection', 'deadlock', 'oom_skew', 'missing_file'];

const p95 = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * 0.95))] : 0);

export function health(dag: DagSpec, runs: DagRun[]): TaskHealth[] {
  const mine = runs.filter((r) => r.dagId === dag.id && (r.state === 'success' || r.state === 'failed'));
  return dag.tasks.map((t) => {
    const tis = mine.map((r) => r.tasks[t.id]).filter((ti) => ti && ti.attempts.length);
    const ok = tis.map((ti) => ti.attempts.filter((a) => a.state === 'success').map((a) => a.end! - a.start)).flat();
    return {
      id: t.id,
      runs: tis.length,
      failRate: tis.length ? tis.filter((ti) => ti.state === 'failed').length / tis.length : 0,
      flakyRate: tis.length ? tis.filter((ti) => ti.state === 'success' && ti.attempts.length > 1).length / tis.length : 0,
      avg: ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : 0,
      p95: p95(ok),
      timeout: t.timeout ?? dag.default_args.timeout,
    };
  });
}

/** Longest chain of task durations through the DAG for this run. */
export function criticalPath(r: DagRun): { tasks: string[]; minutes: number } {
  const durOf = (id: string) => r.tasks[id].attempts.reduce((s, a) => s + ((a.end ?? a.plannedEnd) - a.start), 0);
  const best: Record<string, { m: number; via?: string }> = {};
  for (const id of r.dag.order) {
    const t = r.dag.tasks.find((x) => x.id === id)!;
    const prev = t.upstream.map((u) => ({ u, m: best[u].m })).sort((a, b) => b.m - a.m)[0];
    best[id] = { m: (prev?.m ?? 0) + durOf(id), via: prev?.u };
  }
  let end = r.dag.order.reduce((a, b) => (best[b].m > best[a].m ? b : a), r.dag.order[0]);
  const tasks = [end];
  while (best[end].via) tasks.unshift((end = best[end].via!));
  return { tasks, minutes: best[tasks.at(-1)!].m };
}

export function diagnose(r: DagRun, history: DagRun[]): Diagnosis {
  const failed = Object.values(r.tasks).filter((ti) => ti.state === 'failed');
  const roots = failed.map((ti) => ({
    task: ti.taskId,
    reason: ti.attempts.at(-1)?.reason,
    tries: ti.attempts.length,
    blast: downstreamOf(r.dag, ti.taskId).filter((id) => r.tasks[id].state === 'upstream_failed'),
  }));
  const findings: Diagnosis['findings'] = [];
  for (const rc of roots) {
    const transient = rc.reason && TRANSIENT.includes(rc.reason);
    findings.push({
      level: 'error',
      title: `${rc.task}: ${label(rc.reason)}${rc.tries > 1 ? ` on all ${rc.tries} tries` : ''}`,
      detail: `${rc.reason ? ADVICE[rc.reason] : ''}${rc.blast.length ? ` It blocked ${rc.blast.length} downstream task${rc.blast.length > 1 ? 's' : ''} (${rc.blast.join(', ')}).` : ''}${!transient && rc.tries > 1 ? ' Its retries spent compute on a failure that is deterministic; set retries: 0 for this task.' : ''}`,
    });
  }
  const hp = health(r.dag, history);
  for (const h of hp) {
    if (h.runs >= 3 && h.flakyRate >= 0.25)
      findings.push({ level: 'warn', title: `${h.id} is flaky`, detail: `It needed a retry in ${Math.round(h.flakyRate * 100)}% of ${h.runs} runs before passing. Retries hide it today, but they add ${dur(h.avg)} or more to the critical path each time.` });
    if (h.p95 && h.p95 > h.timeout * 0.8)
      findings.push({ level: 'warn', title: `${h.id} is close to its timeout`, detail: `p95 duration is ${dur(h.p95)} against an execution_timeout of ${dur(h.timeout)}. A slightly larger day will time out.` });
  }
  const slas = Object.values(r.tasks).filter((ti) => ti.slaMissed).map((ti) => ti.taskId);
  if (slas.length) findings.push({ level: 'warn', title: `SLA missed by ${slas.length} task${slas.length > 1 ? 's' : ''}`, detail: `${slas.join(', ')} finished late. Shorten the critical path below or move the schedule earlier.` });
  const cp = criticalPath(r);
  if (cp.tasks.length > 1) findings.push({ level: 'info', title: `Critical path: ${dur(cp.minutes)}`, detail: `${cp.tasks.join(' → ')}. Speeding up anything else will not finish the run sooner.` });

  const headline =
    r.state === 'failed'
      ? `The ${fmtDay(r.logical)} run failed at ${roots.map((x) => x.task).join(' and ')} (${roots.map((x) => label(x.reason)).join('; ')}).`
      : r.state === 'success'
        ? `The ${fmtDay(r.logical)} run succeeded in ${dur((r.end ?? 0) - (r.start ?? 0))}${Object.values(r.tasks).some((ti) => ti.attempts.length > 1) ? ', with retries' : ''}.`
        : `The ${fmtDay(r.logical)} run is still ${r.state}.`;
  return { headline, rootCauses: roots, findings, criticalPath: cp };
}
