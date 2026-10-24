import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import Logo from './components/Logo';
import LiveRun from './components/LiveRun';

const GITHUB = 'https://github.com/adityamalviya04692/Project-Orchestra';

const FEATURES = [
  { icon: '⏱', title: 'Real scheduling semantics', text: 'Cron schedules, data intervals, catch-up, max active runs and one run per logical date, the way Airflow does it.' },
  { icon: '↻', title: 'Retries that back off', text: 'Per-task retries with exponential backoff, timeouts and pools. Watch a flaky Spark join fail, wait 5 then 10 minutes, and recover.' },
  { icon: '⇤', title: 'Idempotent backfills', text: 'Backfill a date range safely: days that already succeeded are skipped, failed ones re-run only if you ask.' },
  { icon: '⚑', title: 'SLAs and trigger rules', text: 'all_success, all_done, one_failed and none_failed decide what runs after a failure; SLA misses are flagged live.' },
  { icon: '✚', title: 'A run doctor', text: 'Root cause vs blast radius, transient vs deterministic failures, flaky tasks, p95 vs timeout and the critical path, in plain English.' },
  { icon: '</>', title: 'DAG-as-code', text: 'Edit DAGs as YAML with validation (cycles, unknown upstreams, bad cron) and export a ready Apache Airflow 2 DAG.' },
];

const SCENARIOS = [
  { k: 'Catch-up', t: 'Open the app: four missed days of lakehouse_daily queue up, two run at a time.' },
  { k: 'Flaky task', t: 'engine_history_join hits a skewed key, fails, backs off and retries. The doctor explains why.' },
  { k: 'Chaos', t: 'Inject a failure into quality_gate: retries are skipped, downstream is blocked, notify_team still reports.' },
  { k: 'Backfill', t: 'Backfill the last week of September, then run it again and watch every day get skipped.' },
];

function Reveal({ children, delay = 0, className, as = 'div' }: { children: ReactNode; delay?: number; className?: string; as?: 'div' | 'section' | 'article' | 'li' }) {
  const M = motion[as];
  return (
    <M className={className} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ type: 'spring', stiffness: 260, damping: 30, delay }}>
      {children}
    </M>
  );
}

export default function Landing() {
  return (
    <div className="landing">
      <nav className="lnav">
        <a className="brand" href="#/"><Logo /><span>Orchestra</span></a>
        <div className="lnav-links">
          <a href="#features">Features</a>
          <a href="#scenarios">Try this</a>
          <a href={GITHUB} target="_blank" rel="noreferrer">GitHub</a>
        </div>
        <a className="btn" href="#/app">Open the scheduler</a>
      </nav>

      <header className="hero">
        <div>
          <motion.span className="eyebrow" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}><i /> Airflow-style orchestration · in your browser</motion.span>
          <motion.h1 initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 26, delay: 0.1 }}>
            Pipelines you can <em>watch</em> run.
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.22 }}>
            Orchestra is a pipeline scheduler on a simulated clock. DAGs run on cron schedules, catch up missed days, retry with backoff, miss SLAs and recover — and a run doctor explains every failure.
          </motion.p>
          <motion.div className="cta" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
            <a className="btn big" href="#/app">Open the scheduler</a>
            <a className="btn big ghost" href={GITHUB} target="_blank" rel="noreferrer">View the code</a>
          </motion.div>
          <ul className="points">
            <li>No sign-up</li>
            <li>No backend</li>
            <li>Exports to Airflow</li>
          </ul>
        </div>
        <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 120, damping: 20, delay: 0.2 }}>
          <LiveRun />
        </motion.div>
      </header>

      <section className="features" id="features">
        {FEATURES.map((f) => (
          <article key={f.title}>
            <span className="f-icon" aria-hidden="true">{f.icon}</span>
            <h3>{f.title}</h3>
            <p>{f.text}</p>
          </article>
        ))}
      </section>

      <section className="scenarios" id="scenarios">
        <Reveal className="section-head">
          <span className="kicker">Try this</span>
          <h2>Four things to do in the first two minutes.</h2>
        </Reveal>
        <ol>
          {SCENARIOS.map((s, i) => (
            <li key={s.k}>
              <b>{String(i + 1).padStart(2, '0')} · {s.k}</b>
              <p>{s.t}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="under" aria-label="How it works">
        <Reveal className="section-head">
          <span className="kicker">Under the hood</span>
          <h2>A scheduler loop, not an animation.</h2>
          <p>Each simulated minute the engine does what a real scheduler heartbeat does. Outcomes are seeded by DAG, date, task and try, so every scenario replays exactly.</p>
        </Reveal>
        <Heartbeat />
      </section>

      <section className="final">
        <h2>Break a pipeline on purpose.</h2>
        <p>Then watch it retry, block, report and recover.</p>
        <a className="btn big" href="#/app">Open the scheduler</a>
      </section>

      <footer className="lfoot">
        <span>Orchestra · MIT licensed</span>
        <a href="https://adityamalviya04692.github.io/Portfolio/" target="_blank" rel="noreferrer">Built by Aditya Malviya ↗</a>
      </footer>
    </div>
  );
}

const BEAT = ['Create runs for closed intervals', 'Activate up to max_active_runs', 'Finish attempts, schedule retries', 'Apply trigger rules', 'Start tasks within pools', 'Flag SLAs, close runs'];

/* The scheduler heartbeat as a dial: a hand sweeps the six steps of one engine tick and the step it
   passes lights up. Explanation, so it may move on its own; it pauses off-screen and for reduced motion. */
function Heartbeat() {
  const reduce = useReducedMotion();
  const [step, setStep] = useState(0);
  const [on, setOn] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { threshold: 0.3 });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!on || reduce) return;
    const id = setInterval(() => setStep((s) => (s + 1) % BEAT.length), 1100);
    return () => clearInterval(id);
  }, [on, reduce]);
  return (
    <div className={`beat${on && !reduce ? ' running' : ''}`} ref={ref}>
      <div className="beat-dial" aria-hidden="true">
        <svg viewBox="0 0 220 220">
          <circle cx="110" cy="110" r="92" className="beat-track" />
          {BEAT.map((_, i) => {
            const a = (i / BEAT.length) * Math.PI * 2 - Math.PI / 2;
            return <circle key={i} cx={110 + Math.cos(a) * 92} cy={110 + Math.sin(a) * 92} r={i === step ? 9 : 6} className={`beat-dot${i === step ? ' on' : ''}`} />;
          })}
          <g className="beat-hand" style={{ transform: `rotate(${(step / BEAT.length) * 360}deg)` }}>
            <line x1="110" y1="110" x2="110" y2="34" />
            <circle cx="110" cy="110" r="7" />
          </g>
        </svg>
        <span className="beat-tick">1 simulated minute</span>
      </div>
      <ol className="beat-steps">
        {BEAT.map((label, i) => (
          <li key={label} className={i === step ? 'on' : ''} onMouseEnter={() => setStep(i)}>
            <i>{i + 1}</i>
            {label}
          </li>
        ))}
      </ol>
    </div>
  );
}
