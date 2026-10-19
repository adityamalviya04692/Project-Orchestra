import type { DagRun } from '../engine/types';
import { criticalPath } from '../engine/doctor';
import { STATE_COLOR } from '../states';
import { dur, fmt } from '../engine/time';

/* One run on a timeline: each attempt is a bar (failed attempts in red, the wait before a
   retry dashed), the critical path is outlined, and the SLA deadline is a vertical line. */

export default function GanttView({ run, now, taskId, onSelect }: { run?: DagRun; now: number; taskId?: string; onSelect: (id: string) => void }) {
  if (!run || run.start == null) return <p className="empty">Pick a run that has started to see its timeline.</p>;
  const start = run.start;
  const sla = run.dag.default_args.sla;
  const end = Math.max(run.end ?? now, start + 20, sla ? start + sla : 0);
  const span = end - start;
  const pct = (m: number) => `${((m - start) / span) * 100}%`;
  const width = (a: number, b: number) => `${(Math.max(0.6, b - a) / span) * 100}%`;
  const cp = new Set(run.state === 'success' || run.state === 'failed' ? criticalPath(run).tasks : []);
  const ticks = Array.from({ length: 6 }, (_, i) => start + (span * i) / 5);
  return (
    <div className="gantt">
      <div className="gantt-axis">
        <span />
        <div>
          {ticks.map((t) => (
            <i key={t} style={{ left: pct(t) }}>{fmt(Math.round(t), false)}</i>
          ))}
        </div>
      </div>
      {run.dag.order.map((id) => {
        const ti = run.tasks[id];
        return (
          <div key={id} className={`gantt-row${id === taskId ? ' sel' : ''}${cp.has(id) ? ' critical' : ''}`} onClick={() => onSelect(id)}>
            <span title={id}>{id}</span>
            <div className="gantt-track">
              {ti.attempts.map((a, i) => {
                const b = a.end ?? Math.min(now, a.plannedEnd);
                const next = ti.attempts[i + 1];
                return (
                  <span key={a.try} style={{ display: 'contents' }}>
                    <b
                      className={`bar ${a.state}`}
                      style={{ left: pct(a.start), width: width(a.start, b), background: a.state === 'running' ? STATE_COLOR.running : a.state === 'failed' ? STATE_COLOR.failed : STATE_COLOR.success }}
                      title={`try ${a.try}: ${a.state} · ${dur(b - a.start)}`}
                    />
                    {a.state === 'failed' && a.end != null && (next || ti.retryAt) && (
                      <b className="bar wait" style={{ left: pct(a.end), width: width(a.end, next?.start ?? Math.min(now, ti.retryAt!)) }} title="waiting to retry" />
                    )}
                  </span>
                );
              })}
              {ti.slaMissed && <em className="sla-flag" title="SLA missed">SLA</em>}
            </div>
          </div>
        );
      })}
      {sla != null && (
        <div className="sla-line" style={{ left: `calc(var(--gantt-label) + (100% - var(--gantt-label)) * ${(sla / span).toFixed(4)})` }}>
          <span>SLA {dur(sla)}</span>
        </div>
      )}
      {run.state !== 'running' && run.state !== 'queued' && cp.size > 1 && (
        <p className="gantt-note">
          <i className="cp-swatch" /> Critical path, {dur(criticalPath(run).minutes)}: speeding up any other task will not finish this run sooner.
        </p>
      )}
    </div>
  );
}
