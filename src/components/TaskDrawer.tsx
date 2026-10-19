import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import type { Engine } from '../engine/engine';
import { label } from '../engine/engine';
import type { DagRun } from '../engine/types';
import { STATE_COLOR, STATE_LABEL } from '../states';
import { dur, fmt, fmtDay } from '../engine/time';
import OpIcon from './OpIcon';

/* Task instance details: every attempt with its log, and the operator actions an on-call
   engineer reaches for — clear (re-run), mark success, or inject a failure to test alerting. */

export default function TaskDrawer({ engine, run, taskId, onClose }: { engine: Engine; run: DagRun; taskId: string; onClose: () => void }) {
  const ti = run.tasks[taskId];
  const t = run.dag.tasks.find((x) => x.id === taskId)!;
  const [tab, setTab] = useState(Math.max(0, ti.attempts.length - 1));
  useEffect(() => setTab(Math.max(0, ti.attempts.length - 1)), [ti.attempts.length]);
  const a = ti.attempts[tab];
  const retries = t.retries ?? run.dag.default_args.retries;
  const timeout = t.timeout ?? run.dag.default_args.timeout;
  return (
    <motion.aside
      className="drawer"
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'spring', stiffness: 380, damping: 36 }}
      aria-label={`Task ${taskId}`}
    >
      <header>
        <span className="drawer-icon" style={{ color: STATE_COLOR[ti.state] === 'transparent' ? undefined : STATE_COLOR[ti.state] }}>
          <OpIcon op={t.operator} size={20} />
        </span>
        <div>
          <h3>{taskId}</h3>
          <small>
            {run.dagId} · {fmtDay(run.logical)} · {t.operator}
          </small>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
      </header>
      <div className="facts">
        <span className={`pill state-${ti.state}`} style={{ background: STATE_COLOR[ti.state] === 'transparent' ? undefined : STATE_COLOR[ti.state] }}>{STATE_LABEL[ti.state]}</span>
        <span>tries <b>{ti.tries}</b> / {retries + 1 + (ti.base ?? 0)}</span>
        <span>timeout <b>{dur(timeout)}</b></span>
        <span>rule <b>{t.trigger_rule}</b></span>
        {t.pool && <span>pool <b>{t.pool}</b></span>}
        {ti.retryAt && <span>retry at <b>{fmt(ti.retryAt, false)}</b></span>}
        {ti.slaMissed && <span className="warn">SLA missed</span>}
      </div>
      {t.description && <p className="task-desc">{t.description}</p>}
      <div className="actions">
        <button className="btn small" onClick={() => engine.clearTask(run.id, taskId)} disabled={ti.state === 'none' || ti.state === 'running' || ti.state === 'queued'} title="Re-run this task and everything downstream">↻ Clear + downstream</button>
        <button className="btn small ghost" onClick={() => engine.markSuccess(run.id, taskId)} disabled={ti.state === 'success'}>✓ Mark success</button>
        <button className="btn small danger" onClick={() => engine.injectFailure(run.id, taskId)} disabled={ti.state === 'success' || ti.state === 'skipped'} title={ti.state === 'running' ? 'Fail the running attempt now' : 'Fail the next attempt'}>⚡ Inject failure</button>
      </div>
      {ti.attempts.length ? (
        <>
          <div className="attempt-tabs" role="tablist">
            {ti.attempts.map((x, i) => (
              <button key={x.try} role="tab" aria-selected={i === tab} className={`att ${x.state}`} onClick={() => setTab(i)}>
                Try {x.try}
                <small>{x.state === 'running' ? 'running' : `${x.state} · ${dur((x.end ?? x.plannedEnd) - x.start)}`}</small>
              </button>
            ))}
          </div>
          {a?.reason && a.state === 'failed' && <p className="reason">✕ {label(a.reason)}</p>}
          <pre className="log" aria-label="Task log">
            {a?.log.map((line, i) => (
              <span key={i} className={/ ERROR /.test(line) ? 'e' : / WARN /.test(line) ? 'w' : ''}>{line + '\n'}</span>
            ))}
            {a?.state === 'running' && <span className="cursor">▌</span>}
          </pre>
        </>
      ) : (
        <p className="empty small">{ti.state === 'upstream_failed' ? 'Never started: an upstream task failed.' : ti.state === 'skipped' ? 'Skipped by its trigger rule.' : 'Waiting for upstream tasks.'}</p>
      )}
    </motion.aside>
  );
}
