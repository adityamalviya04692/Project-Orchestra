/* Sample DAGs. They mirror real lakehouse work: a daily medallion pipeline with a skewed
   Spark join (the classic flaky task), an hourly streaming compaction, a weekly feature build. */

export const LAKEHOUSE = `id: lakehouse_daily
description: Engine-history lakehouse, bronze → silver → gold, refreshed for Power BI
owner: data-eng
tags: [lakehouse, databricks, daily]
schedule: "0 2 * * *"        # 02:00 UTC every day
start_date: 2026-10-01
catchup: true                # create a run for every missed day
max_active_runs: 2
default_args:
  retries: 2
  retry_delay: 5             # minutes
  retry_exponential: true    # 5, 10, 20…
  timeout: 60
  sla: 150                   # whole run within 2.5 h
pools:
  warehouse: 1               # one writer at a time
tasks:
  - id: wait_for_sap_drop
    operator: sensor
    duration: [3, 9]
  - id: ingest_engine_events
    operator: extract
    duration: [6, 12]
    fail_rate: 0.08
  - id: ingest_maintenance
    operator: extract
    duration: [4, 9]
  - id: ingest_sap_orders
    operator: extract
    upstream: [wait_for_sap_drop]
    duration: [3, 7]
  - id: silver_engine_events
    operator: spark
    upstream: [ingest_engine_events]
    duration: [8, 15]
  - id: silver_maintenance
    operator: spark
    upstream: [ingest_maintenance]
    duration: [4, 8]
  - id: engine_history_join
    operator: spark
    upstream: [silver_engine_events, silver_maintenance]
    duration: [14, 30]
    fail_rate: 0.4
    failure: oom_skew
    description: Joins engine events to maintenance on engine_id (a few engines are very hot)
  - id: quality_gate
    operator: check
    upstream: [engine_history_join]
    duration: [2, 4]
    fail_rate: 0.07
    retries: 0               # retrying will not fix bad data
  - id: dbt_gold_star_schema
    operator: dbt
    upstream: [quality_gate, ingest_sap_orders]
    duration: [6, 12]
  - id: refresh_powerbi
    operator: load
    upstream: [dbt_gold_star_schema]
    duration: [2, 5]
    pool: warehouse
  - id: notify_team
    operator: notify
    upstream: [refresh_powerbi]
    duration: [1, 1]
    trigger_rule: all_done   # always report, even on failure
`;

export const EVENTS = `id: events_hourly
description: Hourly compaction of streamed telemetry into silver, with a freshness SLA
owner: data-eng
tags: [streaming, hourly]
schedule: "@hourly"
start_date: 2026-10-01
catchup: false               # only the latest hour matters
max_active_runs: 1
default_args:
  retries: 1
  retry_delay: 3
  timeout: 40
  sla: 45
tasks:
  - id: wait_for_partition
    operator: sensor
    duration: [1, 4]
  - id: compact_telemetry
    operator: spark
    upstream: [wait_for_partition]
    duration: [6, 14]
    fail_rate: 0.05
    failure: timeout
  - id: dedupe_events
    operator: spark
    upstream: [compact_telemetry]
    duration: [3, 7]
  - id: freshness_check
    operator: check
    upstream: [dedupe_events]
    duration: [1, 2]
  - id: on_failure_page
    operator: notify
    upstream: [compact_telemetry, dedupe_events, freshness_check]
    duration: [1, 1]
    trigger_rule: one_failed  # runs only when something failed
`;

export const FEATURES = `id: features_weekly
description: Weekly feature snapshot for the maintenance-prediction model
owner: ml-platform
tags: [ml, weekly]
schedule: "0 4 * * 1"        # Mondays 04:00 UTC
start_date: 2026-09-01
catchup: false
max_active_runs: 1
default_args:
  retries: 1
  retry_delay: 10
  timeout: 90
tasks:
  - id: extract_flight_hours
    operator: extract
    duration: [10, 20]
  - id: extract_part_changes
    operator: extract
    duration: [8, 15]
    fail_rate: 0.1
    failure: schema_drift
  - id: build_features
    operator: spark
    upstream: [extract_flight_hours, extract_part_changes]
    duration: [25, 45]
  - id: validate_features
    operator: check
    upstream: [build_features]
    duration: [3, 6]
  - id: publish_feature_table
    operator: load
    upstream: [validate_features]
    duration: [4, 8]
`;

export const SAMPLES = [LAKEHOUSE, EVENTS, FEATURES];
