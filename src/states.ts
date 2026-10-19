import type { RunState, TaskState } from './engine/types';

/* Task-state colours follow the conventions engineers know from Airflow's UI, so a grid of
   squares reads at a glance. */
export const STATE_COLOR: Record<TaskState | RunState, string> = {
  none: 'transparent',
  queued: '#94a3b8',
  running: '#3b82f6',
  success: '#22c55e',
  failed: '#ef4444',
  up_for_retry: '#f59e0b',
  upstream_failed: '#f97316',
  skipped: '#e879f9',
};

export const STATE_LABEL: Record<TaskState | RunState, string> = {
  none: 'not started',
  queued: 'queued',
  running: 'running',
  success: 'success',
  failed: 'failed',
  up_for_retry: 'up for retry',
  upstream_failed: 'upstream failed',
  skipped: 'skipped',
};
