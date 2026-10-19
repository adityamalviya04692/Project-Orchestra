import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import Logo from './components/Logo';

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
          <DemoDag />
        </motion.div>
      </header>

      <section className="features" id="features">
        {FEATURES.map((f, i) => (
          <Reveal as="article" key={f.title} delay={(i % 3) * 0.06}>
            <span className="f-icon" aria-hidden="true">{f.icon}</span>
            <h3>{f.title}</h3>
            <p>{f.text}</p>
          </Reveal>
        ))}
      </section>

      <section className="scenarios" id="scenarios">
        <Reveal className="section-head">
          <span className="kicker">Try this</span>
          <h2>Four things to do in the first two minutes.</h2>
        </Reveal>
        <ol>
          {SCENARIOS.map((s, i) => (
            <Reveal as="li" key={s.k} delay={i * 0.06}>
              <b>{String(i + 1).padStart(2, '0')} · {s.k}</b>
              <p>{s.t}</p>
            </Reveal>
          ))}
        </ol>
      </section>

      <section className="under" aria-label="How it works">
        <Reveal className="section-head">
          <span className="kicker">Under the hood</span>
          <h2>A scheduler loop, not an animation.</h2>
          <p>Each simulated minute the engine does what a real scheduler heartbeat does. Outcomes are seeded by DAG, date, task and try, so every scenario replays exactly.</p>
        </Reveal>
        <div className="loop">
          {['Create runs for closed intervals', 'Activate up to max_active_runs', 'Finish attempts · schedule retries', 'Apply trigger rules', 'Start tasks within pools', 'Flag SLAs · close runs'].map((s, i) => (
            <Reveal key={s} delay={i * 0.05} className="loop-step"><i>{i + 1}</i>{s}</Reveal>
          ))}
        </div>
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

/* A looping miniature run: tasks light up in dependency order, one fails and retries. */
function DemoDag() {
  const nodes = [
    { id: 'ingest_events', x: 20, y: 30, d: 0 },
    { id: 'ingest_maint', x: 20, y: 130, d: 0.4 },
    { id: 'silver_events', x: 220, y: 30, d: 1.2 },
    { id: 'silver_maint', x: 220, y: 130, d: 1.4 },
    { id: 'history_join', x: 420, y: 80, d: 2.4, retry: true },
    { id: 'gold_dbt', x: 620, y: 80, d: 4.6 },
  ];
  const edges = [[0, 2], [1, 3], [2, 4], [3, 4], [4, 5]];
  return (
    <div className="demo" aria-hidden="true">
      <div className="demo-bar"><i /><i /><i /><span>lakehouse_daily · 2026-10-06</span></div>
      <svg viewBox="0 0 800 220">
        {edges.map(([a, b]) => {
          const A = nodes[a];
          const B = nodes[b];
          const x1 = A.x + 160, y1 = A.y + 28, x2 = B.x, y2 = B.y + 28, mx = (x1 + x2) / 2;
          return <path key={`${a}${b}`} className="d-edge" style={{ animationDelay: `${B.d}s` }} d={`M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`} />;
        })}
        {nodes.map((n) => (
          <g key={n.id} transform={`translate(${n.x} ${n.y})`} className={`d-node${n.retry ? ' retry' : ''}`} style={{ animationDelay: `${n.d}s` }}>
            <rect width="160" height="56" rx="12" />
            <rect className="d-state" width="5" height="56" rx="2.5" style={{ animationDelay: `${n.d}s` }} />
            <text x="18" y="25">{n.id}</text>
            <text x="18" y="42" className="d-sub">{n.retry ? 'try 2 · recovered' : 'success'}</text>
          </g>
        ))}
      </svg>
      <div className="demo-feed">
        <span className="w">engine_history_join failed (executor OOM, skewed join) · retry 1/2 in 5m</span>
        <span className="s">Run 2026-10-06 succeeded in 1h 12m</span>
      </div>
    </div>
  );
}
