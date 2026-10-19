# Orchestra — a pipeline orchestrator you can watch run

An Airflow-style scheduler on a simulated clock, in the browser. DAGs run on cron
schedules, catch up missed days, retry with exponential backoff, respect pools and
max active runs, miss SLAs and recover — and a **run doctor** explains every failure.

**Live:** https://adityamalviya04692.github.io/Project-Orchestra/

## What it shows

- **Real scheduling semantics.** Cron (`*/15`, ranges, lists, presets), data intervals,
  catch-up, `max_active_runs`, one run per logical date.
- **Retries, timeouts, pools.** Per-task retries with exponential backoff, execution
  timeouts, pool slots (e.g. one warehouse writer at a time).
- **Trigger rules.** `all_success`, `all_done`, `one_failed`, `none_failed` — a notify task
  still reports when the pipeline fails; an on-failure pager is skipped when it doesn't.
- **Idempotent backfills.** Successful dates are skipped; failed ones re-run only on request.
- **Operator actions.** Clear a task and its downstream, mark success, inject a failure
  (chaos testing), pause a DAG, trigger manual runs.
- **Run doctor.** Root cause vs blast radius, transient vs deterministic failures,
  flaky-task detection, p95 vs timeout and the critical path, with concrete fixes
  (AQE skew join, `mode=reschedule` sensors, `retries: 0` on quality gates…).
- **DAG-as-code.** YAML with validation (cycles, unknown upstreams, bad cron, undeclared
  pools) and export to a ready **Apache Airflow 2** DAG file.
- **Views.** Live graph, Airflow-style grid, per-run Gantt with SLA line and critical
  path, task logs per attempt, event stream.

Outcomes are seeded by (DAG, logical date, task, try), so every scenario replays exactly.

## Run locally

```bash
npm install
npm run dev
```

`npm test` runs the engine tests (cron, catch-up, backoff, trigger rules, timeouts,
backfill, clear, pools, determinism, doctor, export).

## Stack

React 19 · TypeScript · Vite · Motion · yaml · Vitest · GitHub Pages

MIT © Aditya Malviya
