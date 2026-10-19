import { useMemo } from 'react';
import { diagnose, health } from '../engine/doctor';
import type { DagRun, DagSpec } from '../engine/types';
import { dur, fmtShortDay } from '../engine/time';
import { STATE_COLOR } from '../states';

/* The run doctor in the UI: a headline, root causes with their blast radius, findings across
   the DAG's history, and a task health table (failure %, flaky %, p95 vs timeout). */

export default function DoctorView({ dag, runs, run, onPickRun, onSelectTask }: { dag: DagSpec; runs: DagRun[]; run?: DagRun; onPickRun: (id: string) => void; onSelectTask: (id: string) => void }) {
  const finished = runs.filter((r) => r.state === 'success' || r.state === 'failed');
  const target = run && (run.state === 'success' || run.state === 'failed') ? run : [...finished].reverse().find((r) => r.state === 'failed') ?? finished.at(-1);
  const d = useMemo(() => (target ? diagnose(target, runs) : null), [target, runs]);
  const hp = useMemo(() => health(dag, runs), [dag, runs]);
  if (!target || !d) return <p className="empty">The doctor reads finished runs. Let a run complete (or fast-forward a day).</p>;
  return (
    <div className="doctor">
      <div className="doctor-runs">
        {finished.slice(-14).map((r) => (
          <button key={r.id} className={r.id === target.id ? 'on' : ''} onClick={() => onPickRun(r.id)} title={r.id}>
            <i style={{ background: STATE_COLOR[r.state] }} />
            {fmtShortDay(r.logical)}
          </button>
        ))}
      </div>
      <h3 className={`headline ${target.state}`}>{d.headline}</h3>
      {d.rootCauses.length > 0 && (
        <div className="roots">
          {d.rootCauses.map((rc) => (
            <button key={rc.task} className="root" onClick={() => onSelectTask(rc.task)}>
              <span className="root-k">Root cause</span>
              <b>{rc.task}</b>
              <small>{rc.tries} {rc.tries === 1 ? 'try' : 'tries'}</small>
              {rc.blast.length > 0 && <span className="blast">blocked → {rc.blast.join(', ')}</span>}
            </button>
          ))}
        </div>
      )}
      <ul className="findings">
        {d.findings.map((f) => (
          <li key={f.title} className={f.level}>
            <b>{f.title}</b>
            <p>{f.detail}</p>
          </li>
        ))}
      </ul>
      <h4>Task health · {finished.filter((r) => r.dagId === dag.id).length} finished runs</h4>
      <div className="health">
        <div className="health-row head">
          <span>task</span>
          <span>failed</span>
          <span>needed retry</span>
          <span>p95 vs timeout</span>
        </div>
        {hp.map((h) => (
          <div key={h.id} className="health-row" onClick={() => onSelectTask(h.id)}>
            <span title={h.id}>{h.id}</span>
            <span className={h.failRate > 0.1 ? 'bad' : ''}>{Math.round(h.failRate * 100)}%</span>
            <span className={h.flakyRate >= 0.25 ? 'warnc' : ''}>{Math.round(h.flakyRate * 100)}%</span>
            <span className="meter" title={`p95 ${dur(h.p95)} of ${dur(h.timeout)}`}>
              <i style={{ width: `${Math.min(100, (h.p95 / h.timeout) * 100)}%`, background: h.p95 > h.timeout * 0.8 ? STATE_COLOR.up_for_retry : 'var(--brand)' }} />
              <em>{h.p95 ? `${dur(h.p95)} / ${dur(h.timeout)}` : '—'}</em>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
