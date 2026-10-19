import type { DagRun, DagSpec } from '../engine/types';
import { STATE_COLOR, STATE_LABEL } from '../states';
import { dur, fmtShortDay, fmt } from '../engine/time';

/* Airflow's grid: one column per run (oldest left), one row per task. The bar above each
   column shows run duration, so slow or failing days stand out immediately. */

export default function GridView({ dag, runs, runId, taskId, onPick }: { dag: DagSpec; runs: DagRun[]; runId?: string; taskId?: string; onPick: (runId: string, taskId?: string) => void }) {
  const cols = runs.slice(-24);
  const longest = Math.max(30, ...cols.map((r) => (r.end ?? r.start ?? r.created) - (r.start ?? r.created)));
  if (!cols.length) return <p className="empty">No runs yet: press play, trigger a run, or start a backfill.</p>;
  return (
    <div className="grid-wrap">
      <table className="grid">
        <thead>
          <tr>
            <th />
            {cols.map((r) => {
              const took = (r.end ?? r.start ?? r.created) - (r.start ?? r.created);
              return (
                <th key={r.id} className={r.id === runId ? 'sel' : ''}>
                  <button className="run-bar" onClick={() => onPick(r.id)} title={`${fmt(r.logical)} · ${r.kind} · ${STATE_LABEL[r.state]}${r.start ? ` · ${dur(took)}` : ''}`}>
                    <span style={{ height: `${Math.max(6, (took / longest) * 64)}px`, background: STATE_COLOR[r.state] }} className={r.kind !== 'scheduled' ? 'kind-' + r.kind : ''} />
                  </button>
                  <small>{fmtShortDay(r.logical)}</small>
                  {r.kind !== 'scheduled' && <i className="kind-dot" title={r.kind}>{r.kind === 'backfill' ? 'B' : 'M'}</i>}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {dag.order.map((id) => (
            <tr key={id} className={id === taskId ? 'sel' : ''}>
              <th scope="row" title={id}>{id}</th>
              {cols.map((r) => {
                const ti = r.tasks[id];
                const s = ti?.state ?? 'none';
                return (
                  <td key={r.id} className={r.id === runId ? 'sel' : ''}>
                    <button
                      className={`cell state-${s}`}
                      style={{ background: STATE_COLOR[s] }}
                      onClick={() => onPick(r.id, id)}
                      title={`${id} · ${fmtShortDay(r.logical)} · ${STATE_LABEL[s]}${ti && ti.tries > 1 ? ` · ${ti.tries} tries` : ''}`}
                      aria-label={`${id} on ${fmtShortDay(r.logical)}: ${STATE_LABEL[s]}`}
                    >
                      {ti && ti.tries > 1 && <i>{ti.tries}</i>}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
