import { parse as parseYaml } from 'yaml';
import { parseCron } from './cron';
import { parseDate } from './time';
import type { DagSpec, FailureKind, Operator, TaskSpec, TriggerRule } from './types';

/* DAG definitions are YAML. Parsing validates everything a scheduler would reject at
   import time: unknown keys of the wrong type, missing upstream tasks, cycles, bad cron. */

export interface ParseResult {
  dag?: DagSpec;
  errors: string[];
}

const OPERATORS: Operator[] = ['sensor', 'extract', 'spark', 'dbt', 'check', 'load', 'notify', 'python'];
const RULES: TriggerRule[] = ['all_success', 'all_done', 'one_failed', 'none_failed'];
const FAILURES: FailureKind[] = ['oom_skew', 'timeout', 'connection', 'data_quality', 'schema_drift', 'deadlock', 'missing_file', 'test_failure'];
const DEFAULT_FAILURE: Record<Operator, FailureKind> = {
  sensor: 'missing_file', extract: 'connection', spark: 'oom_skew', dbt: 'test_failure', check: 'data_quality', load: 'deadlock', notify: 'connection', python: 'timeout',
};
const ID = /^[a-z][a-z0-9_]*$/;

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === 'string' ? [v] : []);

/** Kahn's algorithm: dependency order, depth per task, and any tasks caught in a cycle. */
export function topo(tasks: Pick<TaskSpec, 'id' | 'upstream'>[]) {
  const indeg = new Map(tasks.map((t) => [t.id, t.upstream.length]));
  const down = new Map<string, string[]>(tasks.map((t) => [t.id, []]));
  tasks.forEach((t) => t.upstream.forEach((u) => down.get(u)?.push(t.id)));
  const layer: Record<string, number> = {};
  const queue = tasks.filter((t) => !t.upstream.length).map((t) => t.id);
  queue.forEach((id) => (layer[id] = 0));
  const order: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const d of down.get(id) ?? []) {
      layer[d] = Math.max(layer[d] ?? 0, layer[id] + 1);
      indeg.set(d, indeg.get(d)! - 1);
      if (indeg.get(d) === 0) queue.push(d);
    }
  }
  const cyclic = tasks.map((t) => t.id).filter((id) => !order.includes(id));
  return { order, layer, cyclic };
}

export function parseDag(source: string): ParseResult {
  const errors: string[] = [];
  let raw: Record<string, unknown>;
  try {
    raw = parseYaml(source) as Record<string, unknown>;
  } catch (e) {
    return { errors: [`YAML: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`] };
  }
  if (!raw || typeof raw !== 'object') return { errors: ['The file must be a YAML mapping with id, schedule and tasks.'] };

  const id = String(raw.id ?? '');
  if (!ID.test(id)) errors.push(`id: "${id}" must be snake_case (letters, digits, underscores).`);
  const schedule = String(raw.schedule ?? '@daily');
  try {
    parseCron(schedule);
  } catch (e) {
    errors.push(`schedule: ${e instanceof Error ? e.message : e}`);
  }
  const start = parseDate(String(raw.start_date ?? '2026-10-01'));
  if (!Number.isFinite(start)) errors.push(`start_date: "${raw.start_date}" is not a date (use YYYY-MM-DD).`);

  const da = (raw.default_args ?? {}) as Record<string, unknown>;
  const default_args = {
    retries: num(da.retries, 1),
    retry_delay: num(da.retry_delay, 5),
    retry_exponential: da.retry_exponential === true,
    timeout: num(da.timeout, 120),
    sla: typeof da.sla === 'number' ? da.sla : undefined,
  };
  const pools: Record<string, number> = {};
  for (const [k, v] of Object.entries((raw.pools ?? {}) as Record<string, unknown>)) pools[k] = Math.max(1, num(v, 1));

  const rawTasks = Array.isArray(raw.tasks) ? (raw.tasks as Record<string, unknown>[]) : [];
  if (!rawTasks.length) errors.push('tasks: add at least one task.');
  const seen = new Set<string>();
  const tasks: TaskSpec[] = rawTasks.map((t, i) => {
    const tid = String(t.id ?? `task_${i + 1}`);
    if (!ID.test(tid)) errors.push(`tasks[${i}].id: "${tid}" must be snake_case.`);
    if (seen.has(tid)) errors.push(`tasks: "${tid}" is defined twice.`);
    seen.add(tid);
    const op = String(t.operator ?? 'python') as Operator;
    if (!OPERATORS.includes(op)) errors.push(`${tid}.operator: "${op}" is not one of ${OPERATORS.join(', ')}.`);
    const d = Array.isArray(t.duration) ? t.duration.map(Number) : [num(t.duration, 5), num(t.duration, 5)];
    const rule = String(t.trigger_rule ?? 'all_success') as TriggerRule;
    if (!RULES.includes(rule)) errors.push(`${tid}.trigger_rule: "${rule}" is not one of ${RULES.join(', ')}.`);
    const failure = (t.failure ? String(t.failure) : DEFAULT_FAILURE[op] ?? 'timeout') as FailureKind;
    if (!FAILURES.includes(failure)) errors.push(`${tid}.failure: "${failure}" is not one of ${FAILURES.join(', ')}.`);
    const pool = t.pool ? String(t.pool) : undefined;
    if (pool && !(pool in pools)) errors.push(`${tid}.pool: "${pool}" is not declared under pools.`);
    return {
      id: tid,
      operator: op,
      upstream: list(t.upstream),
      duration: [Math.max(1, Math.min(d[0], d[1] ?? d[0])), Math.max(1, d[1] ?? d[0], d[0])] as [number, number],
      fail_rate: Math.min(1, Math.max(0, num(t.fail_rate, 0))),
      failure,
      retries: typeof t.retries === 'number' ? t.retries : undefined,
      timeout: typeof t.timeout === 'number' ? t.timeout : undefined,
      sla: typeof t.sla === 'number' ? t.sla : undefined,
      pool,
      trigger_rule: rule,
      description: t.description ? String(t.description) : undefined,
    };
  });
  for (const t of tasks) for (const u of t.upstream) if (!seen.has(u)) errors.push(`${t.id}.upstream: "${u}" is not a task in this DAG.`);
  const { order, layer, cyclic } = topo(tasks.map((t) => ({ id: t.id, upstream: t.upstream.filter((u) => seen.has(u)) })));
  if (cyclic.length) errors.push(`Cycle detected: ${cyclic.join(', ')} depend on each other (directly or through a loop) and could never start.`);
  if (errors.length) return { errors };
  return {
    errors,
    dag: {
      id,
      description: String(raw.description ?? ''),
      schedule,
      start_date: start,
      catchup: raw.catchup === true,
      max_active_runs: Math.max(1, num(raw.max_active_runs, 1)),
      owner: String(raw.owner ?? 'data-eng'),
      tags: list(raw.tags),
      default_args,
      pools,
      tasks,
      order,
      layer,
    },
  };
}

/** Every task downstream of `id` (transitively). */
export function downstreamOf(dag: DagSpec, id: string): string[] {
  const out = new Set<string>();
  const walk = (x: string) =>
    dag.tasks.filter((t) => t.upstream.includes(x)).forEach((t) => {
      if (!out.has(t.id)) {
        out.add(t.id);
        walk(t.id);
      }
    });
  walk(id);
  return dag.order.filter((t) => out.has(t));
}
