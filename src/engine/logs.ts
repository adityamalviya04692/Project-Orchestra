import { between } from './rng';
import { fmt, fmtDay } from './time';
import type { FailureKind, TaskSpec } from './types';

/* Task logs in the shape engineers recognise: what ran, on what data, how much, and the
   exact error when it broke. Numbers are seeded so a replay shows the same log. */

const n = (key: string, lo: number, hi: number) => between(key, lo, hi).toLocaleString('en-US');

export function startLog(t: TaskSpec, logical: number, tryNo: number, at: number, key: string): string[] {
  const day = fmtDay(logical);
  const ts = (off: number) => `[${fmt(at + off)}]`;
  const head = [`${ts(0)} INFO  Starting attempt ${tryNo} of ${t.id} (${t.operator}) for logical date ${day}`];
  switch (t.operator) {
    case 'sensor':
      return [...head, `${ts(0)} INFO  Poking for abfss://landing/${t.id.replace(/^wait_for_/, '')}/${day}/_SUCCESS every 60s`];
    case 'extract':
      return [...head, `${ts(0)} INFO  Connecting to source ${t.id.replace(/^(ingest|extract)_/, '')}`, `${ts(1)} INFO  Incremental window ${day} 00:00 → ${day} 23:59 (watermark column: updated_at)`];
    case 'spark':
      return [...head, `${ts(0)} INFO  Submitting job to cluster de-prod-01 (8 × Standard_E8ds_v5, Photon)`, `${ts(1)} INFO  AQE enabled · shuffle partitions 400 · input ${n(key + 'gb', 6, 48)} GB`];
    case 'dbt':
      return [...head, `${ts(0)} INFO  dbt build --select +${t.id.replace(/^dbt_/, '')} --target prod`, `${ts(1)} INFO  Found ${n(key + 'm', 18, 64)} models, ${n(key + 't', 40, 180)} tests`];
    case 'check':
      return [...head, `${ts(0)} INFO  Running ${n(key + 'e', 8, 24)} expectations against silver tables for ${day}`];
    case 'load':
      return [...head, `${ts(0)} INFO  Opening connection to warehouse (pool size 4)`];
    case 'notify':
      return [...head, `${ts(0)} INFO  Rendering run summary for #data-alerts`];
    default:
      return [...head, `${ts(0)} INFO  Executing callable ${t.id}()`];
  }
}

export function endLog(t: TaskSpec, ok: boolean, reason: FailureKind | undefined, at: number, key: string): string[] {
  const ts = `[${fmt(at)}]`;
  if (ok) {
    switch (t.operator) {
      case 'sensor':
        return [`${ts} INFO  Found _SUCCESS marker; criteria met`, `${ts} INFO  Task succeeded`];
      case 'extract':
        return [`${ts} INFO  Fetched ${n(key + 'r', 120_000, 4_800_000)} rows (${n(key + 'mb', 40, 900)} MB) → bronze`, `${ts} INFO  Task succeeded`];
      case 'spark':
        return [`${ts} INFO  Wrote ${n(key + 'o', 300_000, 9_000_000)} rows to Delta (OPTIMIZE + ZORDER queued)`, `${ts} INFO  Task succeeded`];
      case 'dbt':
        return [`${ts} INFO  Completed successfully · PASS=${n(key + 'p', 60, 220)} WARN=${between(key + 'w', 0, 3)} ERROR=0`, `${ts} INFO  Task succeeded`];
      case 'check':
        return [`${ts} INFO  All expectations passed (null rate ≤ 1%, row count within ±3σ)`, `${ts} INFO  Task succeeded`];
      case 'load':
        return [`${ts} INFO  Refreshed ${between(key + 'd', 3, 12)} datasets`, `${ts} INFO  Task succeeded`];
      default:
        return [`${ts} INFO  Task succeeded`];
    }
  }
  const err: Record<FailureKind, string[]> = {
    oom_skew: [
      `${ts} WARN  Stage 14: 399/400 tasks finished in 41s; task 212 still running (input 18.4 GB vs median 46 MB)`,
      `${ts} ERROR java.lang.OutOfMemoryError: Java heap space — executor 7 lost while processing hot key engine_id=ENG-0042`,
    ],
    timeout: [`${ts} ERROR AirflowTaskTimeout: task exceeded execution_timeout of ${t.timeout ?? 'the default'} min`],
    connection: [`${ts} ERROR requests.exceptions.ConnectTimeout: source API did not respond within 30s (HTTP 504 from gateway)`],
    data_quality: [`${ts} ERROR Expectation failed: expect_column_values_to_not_be_null(engine_id) — 7.2% null (threshold 1%)`, `${ts} ERROR ${between(key + 'f', 2, 4)} of ${between(key + 'e', 8, 24)} expectations failed; blocking promotion to gold`],
    schema_drift: [`${ts} ERROR AnalysisException: cannot resolve column 'fuel_flow_rate' — source schema changed (new column fuel_flow_kg_h)`],
    deadlock: [`${ts} ERROR pyodbc.Error: (40001) Transaction was deadlocked on lock resources and chosen as the victim`],
    missing_file: [`${ts} ERROR AirflowSensorTimeout: _SUCCESS marker not found after the poke window`],
    test_failure: [`${ts} ERROR Failure in test unique_dim_engine_engine_id (models/gold/dim_engine.yml)`, `${ts} ERROR   Got ${between(key + 'dup', 3, 40)} results, configured to fail if != 0`],
  };
  return [...err[reason ?? 'timeout'], `${ts} ERROR Task failed`];
}
