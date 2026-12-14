import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import BackfillDialog from './components/BackfillDialog';
import CodeView from './components/CodeView';
import DoctorView from './components/DoctorView';
import EventFeed from './components/EventFeed';
import GanttView from './components/GanttView';
import GraphView from './components/GraphView';
import GridView from './components/GridView';
import Logo from './components/Logo';
import TaskDrawer from './components/TaskDrawer';
import { describe } from './engine/cron';
import { parseDag } from './engine/parse';
import { SAMPLES } from './engine/samples';
import { dur, fmt, fmtShortDay, toDate } from './engine/time';
import type { DagRun } from './engine/types';
import { STATE_COLOR, STATE_LABEL } from './states';
import { createEngine, loadSources, saveSources, useClock, useEngineVersion } from './useEngine';

/* Orchestra workspace: DAG list and event feed on the left, the selected DAG in the middle
   (graph, grid, Gantt, code, doctor), task details in a drawer. The clock is simulated and can
   be played at different speeds or fast-forwarded. */

type View = 'graph' | 'grid' | 'gantt' | 'code' | 'doctor';
const VIEWS: { id: View; label: string }[] = [
  { id: 'graph', label: 'Graph' },
  { id: 'grid', label: 'Grid' },
  { id: 'gantt', label: 'Gantt' },
  { id: 'code', label: 'Code' },
  { id: 'doctor', label: 'Doctor' },
];
const SPEEDS = [1, 10, 60, 360];

export default function App() {
  const [sources, setSources] = useState(loadSources);
  const [engine, setEngine] = useState(() => createEngine(sources));
  useEngineVersion(engine);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(10);
  useClock(engine, playing, speed);

  const dags = engine.dagList();
  const [dagId, setDagId] = useState(dags[0]?.id ?? '');
  const dag = engine.dag(dagId) ?? dags[0];
  const [view, setView] = useState<View>('graph');
  const [runId, setRunId] = useState<string | undefined>();
  const [taskId, setTaskId] = useState<string | undefined>();
  const [backfill, setBackfill] = useState(false);

  const runs = engine.runs.filter((r) => r.dagId === dag?.id).sort((a, b) => a.logical - b.logical || a.created - b.created);
  // Follow the newest active run until the user picks one.
  const [pinned, setPinned] = useState(false);
  const auto = [...runs].reverse().find((r) => r.state === 'running') ?? runs.at(-1);
  const run = (pinned ? runs.find((r) => r.id === runId) : undefined) ?? auto;
  useEffect(() => {
    setPinned(false);
    setTaskId(undefined);
  }, [dagId]);

  const pick = (rid: string, tid?: string) => {
    setRunId(rid);
    setPinned(true);
    if (tid) setTaskId(tid);
  };

  const source = sources.find((s) => parseDag(s).dag?.id === dag?.id) ?? '';
  const apply = (src: string) => {
    const { dag: d } = parseDag(src);
    if (!d) return;
    const next = sources.map((s) => (parseDag(s).dag?.id === dag.id ? src : s));
    setSources(next);
    saveSources(next);
    engine.setDag(d);
    if (d.id !== dag.id) setDagId(d.id);
  };
  const resetDag = () => {
    const sample = SAMPLES.find((s) => parseDag(s).dag?.id === dag.id);
    if (sample) apply(sample);
  };
  const restart = () => {
    setEngine(createEngine(sources));
    setPinned(false);
    setTaskId(undefined);
  };

  const stats = useMemo(() => {
    const done = runs.filter((r) => r.state === 'success' || r.state === 'failed');
    const ok = done.filter((r) => r.state === 'success');
    const avg = ok.length ? ok.reduce((s, r) => s + (r.end! - r.start!), 0) / ok.length : 0;
    return { done: done.length, rate: done.length ? ok.length / done.length : 0, avg, active: runs.filter((r) => r.state === 'running').length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine.version, dag?.id]);

  const now = toDate(engine.clock);
  const nextRun = dag ? engine.nextRun(dag.id) : undefined;
  if (!dag) return null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="shell">
        <header className="appbar">
          <a className="brand" href="#/" aria-label="Orchestra home">
            <Logo />
            <span>Orchestra</span>
          </a>
          <div className="clock" aria-live="off">
            <span className="clock-day">{now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}</span>
            <b>{fmt(engine.clock, false)}</b>
            <small>UTC · simulated</small>
          </div>
          <div className="transport" role="group" aria-label="Simulation controls">
            <button className="play" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚' : '▶'}</button>
            <div className="seg small">
              {SPEEDS.map((s) => (
                <button key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)} title={`${s} simulated minute${s > 1 ? 's' : ''} per second`}>
                  {s === 1 ? '1×' : s === 60 ? '1h/s' : s === 360 ? '6h/s' : `${s}×`}
                </button>
              ))}
            </div>
            <button className="btn small ghost" onClick={() => engine.tick(60)} title="Fast-forward one hour">+1h</button>
            <button className="btn small ghost" onClick={() => engine.tick(1440)} title="Fast-forward one day">+1d</button>
            <button className="btn small ghost" onClick={restart} title="Restart the simulation from 6 Oct 01:45">↺</button>
          </div>
        </header>

        <div className="workspace">
          <aside className="sidebar">
            <h3>DAGs</h3>
            <ul className="dag-list">
              {dags.map((d) => {
                const rs = engine.runs.filter((r) => r.dagId === d.id).sort((a, b) => a.logical - b.logical).slice(-12);
                const paused = engine.paused.has(d.id);
                const nr = engine.nextRun(d.id);
                return (
                  <li key={d.id} className={d.id === dag.id ? 'on' : ''}>
                    <button className="dag-card" onClick={() => setDagId(d.id)}>
                      <span className="dag-name">{d.id}</span>
                      <small>{describe(d.schedule)}</small>
                      <span className="mini-runs">
                        {rs.map((r) => (
                          <i key={r.id} style={{ background: STATE_COLOR[r.state] }} className={r.state === 'running' ? 'pulse' : ''} title={`${fmtShortDay(r.logical)} · ${STATE_LABEL[r.state]}`} />
                        ))}
                      </span>
                      <small className="next">{paused ? 'paused' : nr ? `next run ${nr.due > engine.clock ? `in ${dur(nr.due - engine.clock)}` : 'now'}` : ''}</small>
                    </button>
                    <label className="toggle" title={paused ? 'Unpause' : 'Pause'}>
                      <input type="checkbox" checked={!paused} onChange={(e) => engine.setPaused(d.id, !e.target.checked)} />
                      <span />
                    </label>
                  </li>
                );
              })}
            </ul>
            <h3>Events</h3>
            <EventFeed
              events={engine.events}
              onPick={(e) => {
                setDagId(e.dagId);
                if (e.runId) pick(e.runId, e.taskId);
              }}
            />
          </aside>

          <main className="stage">
            <section key={dag.id} className="dag-head">
              <div>
                <h1>{dag.id}</h1>
                <p>{dag.description}</p>
                <div className="tags">
                  <span className="tag sched">⏱ {describe(dag.schedule)}</span>
                  {dag.catchup && <span className="tag">catch-up</span>}
                  <span className="tag">max {dag.max_active_runs} active</span>
                  <span className="tag">retries {dag.default_args.retries}{dag.default_args.retry_exponential ? ' · exp backoff' : ''}</span>
                  {dag.default_args.sla != null && <span className="tag">SLA {dur(dag.default_args.sla)}</span>}
                </div>
              </div>
              <div className="kpis">
                <div><b>{stats.done ? `${Math.round(stats.rate * 100)}%` : '—'}</b><small>success rate</small></div>
                <div><b>{stats.avg ? dur(stats.avg) : '—'}</b><small>avg run</small></div>
                <div><b>{stats.active}</b><small>running</small></div>
                <div><b>{nextRun ? fmt(nextRun.due, false) : '—'}</b><small>next run</small></div>
              </div>
              <div className="head-actions">
                <button className="btn" onClick={() => {
                  const r = engine.trigger(dag.id);
                  if (r) pick(r.id);
                }}>▶ Trigger run</button>
                <button className="btn ghost" onClick={() => setBackfill(true)}>⇤ Backfill…</button>
              </div>
            </section>

            <div className="view-bar">
              <div className="seg" role="tablist">
                {VIEWS.map((v) => (
                  <button key={v.id} role="tab" aria-selected={view === v.id} onClick={() => setView(v.id)}>
                    {view === v.id && <motion.span layoutId="view-pill" className="seg-pill" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                    {v.label}
                  </button>
                ))}
              </div>
              {(view === 'graph' || view === 'gantt') && runs.length > 0 && (
                <RunPicker runs={runs} run={run} onPick={(id) => pick(id)} following={!pinned} onFollow={() => setPinned(false)} />
              )}
              <Legend />
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={dag.id + view} className="view" initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8, transition: { duration: 0.12 } }} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}>
                {view === 'graph' && <GraphView dag={dag} run={run} selected={taskId} onSelect={(t) => run && pick(run.id, t)} />}
                {view === 'grid' && <GridView dag={dag} runs={runs} runId={run?.id} taskId={taskId} onPick={pick} />}
                {view === 'gantt' && <GanttView run={run} now={engine.clock} taskId={taskId} onSelect={(t) => run && pick(run.id, t)} />}
                {view === 'code' && <CodeView source={source} onApply={apply} onReset={resetDag} />}
                {view === 'doctor' && <DoctorView dag={dag} runs={engine.runs} run={pinned ? run : undefined} onPickRun={(id) => pick(id)} onSelectTask={(t) => {
                  const target = pinned && run ? run : [...runs].reverse().find((r) => r.state === 'failed') ?? run;
                  if (target) pick(target.id, t);
                }} />}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        <AnimatePresence>
          {run && taskId && run.tasks[taskId] && <TaskDrawer key={run.id + taskId} engine={engine} run={run} taskId={taskId} onClose={() => setTaskId(undefined)} />}
        </AnimatePresence>
        <BackfillDialog engine={engine} dagId={dag.id} open={backfill} onClose={() => setBackfill(false)} />
      </div>
    </MotionConfig>
  );
}

function RunPicker({ runs, run, onPick, following, onFollow }: { runs: DagRun[]; run?: DagRun; onPick: (id: string) => void; following: boolean; onFollow: () => void }) {
  return (
    <div className="run-picker">
      <select value={run?.id ?? ''} onChange={(e) => onPick(e.target.value)} aria-label="DAG run">
        {[...runs].reverse().map((r) => (
          <option key={r.id} value={r.id}>
            {fmtShortDay(r.logical)} · {r.kind} · {STATE_LABEL[r.state]}
          </option>
        ))}
      </select>
      <button className={`follow${following ? ' on' : ''}`} onClick={onFollow} title="Follow the newest active run">● live</button>
    </div>
  );
}

function Legend() {
  const shown = ['success', 'running', 'up_for_retry', 'failed', 'upstream_failed', 'queued', 'skipped'] as const;
  return (
    <div className="legend" aria-label="State colours">
      {shown.map((s) => (
        <span key={s}><i style={{ background: STATE_COLOR[s] }} />{STATE_LABEL[s]}</span>
      ))}
    </div>
  );
}
