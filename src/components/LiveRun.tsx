import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';

/* The landing hero: one lakehouse_daily run replayed on a fast clock. Tasks go queued → running →
   (one) failed → up_for_retry → running → success in dependency order, data flows along the edges
   that feed a running task, and the event feed tails like the real one. Pure timeline: state is
   derived from the elapsed time, so the loop never drifts. Reduced motion shows the retry moment. */

type State = 'queued' | 'running' | 'failed' | 'retry' | 'success';
type Task = { id: string; x: number; y: number; runs: [number, number][]; fail?: number };

const LOOP = 14; // seconds
const TASKS: Task[] = [
  { id: 'ingest_events', x: 20, y: 24, runs: [[0.4, 1.9]] },
  { id: 'ingest_maint', x: 20, y: 136, runs: [[0.7, 2.3]] },
  { id: 'silver_events', x: 216, y: 24, runs: [[2.1, 3.5]] },
  { id: 'silver_maint', x: 216, y: 136, runs: [[2.5, 3.9]] },
  { id: 'history_join', x: 412, y: 80, runs: [[4.1, 5.4], [7.6, 9.1]], fail: 5.4 },
  { id: 'gold_dbt', x: 608, y: 80, runs: [[9.3, 10.7]] },
];
const EDGES: [number, number][] = [[0, 2], [1, 3], [2, 4], [3, 4], [4, 5]];
const EVENTS: { at: number; text: string; tone?: 'bad' | 'ok' | 'warn' }[] = [
  { at: 0.1, text: 'run lakehouse_daily · 2026-10-06 queued' },
  { at: 0.4, text: 'ingest_events started on pool spark (1/2)' },
  { at: 2.1, text: 'silver_events started' },
  { at: 4.1, text: 'engine_history_join started' },
  { at: 5.4, text: 'engine_history_join failed: executor OOM on a skewed key', tone: 'bad' },
  { at: 5.6, text: 'retry 1/2 scheduled in 5m (exponential backoff)', tone: 'warn' },
  { at: 7.6, text: 'engine_history_join try 2 started' },
  { at: 9.1, text: 'engine_history_join recovered on try 2', tone: 'ok' },
  { at: 10.7, text: 'run succeeded in 1h 12m · SLA met', tone: 'ok' },
];
const RETRY_FROM = 5.4;
const RETRY_TO = 7.6;

function stateAt(task: Task, t: number): State {
  for (const [a, b] of task.runs) if (t >= a && t < b) return 'running';
  if (task.fail !== undefined && t >= task.fail && t < RETRY_TO) return t < task.fail + 0.5 ? 'failed' : 'retry';
  return t >= task.runs[task.runs.length - 1][1] ? 'success' : 'queued';
}

const clock = (t: number) => {
  const minutes = 120 + Math.round((Math.min(t, 11) / 11) * 72); // 02:00 → 03:12 simulated
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
};

export default function LiveRun() {
  const reduce = useReducedMotion();
  const [t, setT] = useState(reduce ? 6.2 : 0);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reduce) return;
    let raf = 0;
    let start = performance.now();
    let visible = true;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start = performance.now() - t * 1000;
    });
    if (root.current) io.observe(root.current);
    const tick = (now: number) => {
      if (visible) setT(((now - start) / 1000) % LOOP);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);

  const states = TASKS.map((task) => stateAt(task, t));
  const events = EVENTS.filter((e) => t >= e.at).slice(-4);
  const done = t >= 10.7;
  const fading = t > LOOP - 0.6; // dissolve before the loop restarts instead of snapping back

  return (
    <div className={`demo live${fading ? ' fading' : ''}`} ref={root} aria-label="A pipeline run replaying: one task fails, backs off, retries and recovers" role="img">
      <div className="demo-bar">
        <i /><i /><i />
        <span>lakehouse_daily · 2026-10-06</span>
        <b className={`run-state ${done ? 'ok' : states[4] === 'failed' || states[4] === 'retry' ? 'warn' : 'go'}`}>{done ? 'success' : states[4] === 'retry' ? 'up for retry' : 'running'}</b>
        <time>{clock(t)} UTC</time>
      </div>
      <svg viewBox="0 0 800 220">
        {EDGES.map(([a, b]) => {
          const A = TASKS[a];
          const B = TASKS[b];
          const x1 = A.x + 172, y1 = A.y + 30, x2 = B.x, y2 = B.y + 30, mx = (x1 + x2) / 2;
          const d = `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`;
          const live = states[a] === 'success' && states[b] === 'running';
          return (
            <g key={`${a}-${b}`}>
              <path className={`d-edge${live ? ' live' : states[b] === 'success' ? ' done' : ''}`} d={d} />
              {live && [0, 0.33, 0.66].map((k) => (
                <circle key={k} r="3.5" className="d-packet">
                  <animateMotion dur="1s" repeatCount="indefinite" begin={`${-k}s`} path={d} />
                </circle>
              ))}
            </g>
          );
        })}
        {TASKS.map((task, i) => {
          const s = states[i];
          const retryLeft = Math.max(0, Math.ceil(((RETRY_TO - t) / (RETRY_TO - RETRY_FROM)) * 5));
          const sub = s === 'running' ? `running · try ${task.fail !== undefined && t >= RETRY_TO ? 2 : 1}` : s === 'failed' ? 'failed · executor OOM' : s === 'retry' ? `retry in ${retryLeft}m` : s;
          return (
            <g key={task.id} transform={`translate(${task.x} ${task.y})`} className={`d-node s-${s}`}>
              {s === 'running' && <rect className="d-ring" width="172" height="60" rx="13" />}
              <rect className="d-box" width="172" height="60" rx="13" />
              <rect className="d-state" width="5" height="60" rx="2.5" />
              <text x="18" y="27">{task.id}</text>
              <text x="18" y="45" className="d-sub">{sub}</text>
            </g>
          );
        })}
      </svg>
      <ol className="demo-feed live-feed" aria-hidden="true">
        {events.map((e) => (
          <li key={e.at} className={e.tone ?? ''}>
            <time>{clock(e.at)}</time> {e.text}
          </li>
        ))}
      </ol>
    </div>
  );
}
