/* Shared types. Time is simulated and measured in whole minutes since the Unix epoch (UTC). */

export type Operator = 'sensor' | 'extract' | 'spark' | 'dbt' | 'check' | 'load' | 'notify' | 'python';
export type TriggerRule = 'all_success' | 'all_done' | 'one_failed' | 'none_failed';

export interface TaskSpec {
  id: string;
  operator: Operator;
  upstream: string[];
  /** Simulated run time range, minutes. */
  duration: [number, number];
  /** Chance an attempt fails (0–1). */
  fail_rate: number;
  /** What a failure looks like; drives the logs and the doctor's advice. */
  failure?: FailureKind;
  retries?: number;
  timeout?: number;
  sla?: number;
  pool?: string;
  trigger_rule: TriggerRule;
  description?: string;
}

export type FailureKind = 'oom_skew' | 'timeout' | 'connection' | 'data_quality' | 'schema_drift' | 'deadlock' | 'missing_file' | 'test_failure';

export interface DefaultArgs {
  retries: number;
  /** Minutes before the first retry. */
  retry_delay: number;
  retry_exponential: boolean;
  timeout: number;
  sla?: number;
}

export interface DagSpec {
  id: string;
  description: string;
  schedule: string;
  start_date: number;
  catchup: boolean;
  max_active_runs: number;
  owner: string;
  tags: string[];
  default_args: DefaultArgs;
  pools: Record<string, number>;
  tasks: TaskSpec[];
  /** Task ids in dependency order, and the layer (depth) of each task. */
  order: string[];
  layer: Record<string, number>;
}

export type TaskState = 'none' | 'queued' | 'running' | 'success' | 'failed' | 'up_for_retry' | 'upstream_failed' | 'skipped';
export type RunState = 'queued' | 'running' | 'success' | 'failed';
export type RunKind = 'scheduled' | 'manual' | 'backfill';

export interface Attempt {
  try: number;
  start: number;
  end?: number;
  plannedEnd: number;
  state: 'running' | 'success' | 'failed';
  reason?: FailureKind;
  log: string[];
}

export interface TaskInstance {
  taskId: string;
  state: TaskState;
  tries: number;
  attempts: Attempt[];
  retryAt?: number;
  queuedAt?: number;
  forceFail?: boolean;
  slaMissed?: boolean;
  /** Tries made before the last clear: retries are counted from here (as Airflow does). */
  base?: number;
}

export interface DagRun {
  id: string;
  dagId: string;
  /** Snapshot of the DAG when the run was created, so editing the YAML never corrupts history. */
  dag: DagSpec;
  logical: number;
  intervalEnd: number;
  kind: RunKind;
  state: RunState;
  created: number;
  start?: number;
  end?: number;
  tasks: Record<string, TaskInstance>;
}

export interface EngineEvent {
  id: number;
  at: number;
  level: 'info' | 'success' | 'warn' | 'error';
  dagId: string;
  runId?: string;
  taskId?: string;
  text: string;
}

export const TERMINAL: TaskState[] = ['success', 'failed', 'upstream_failed', 'skipped'];
