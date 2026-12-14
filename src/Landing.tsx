import { useEffect, useRef, useState } from 'react';

import Logo from './components/Logo';
import LiveRun from './components/LiveRun';

const GITHUB = 'https://github.com/adityamalviya04692/Project-Orchestra';

const FEATURES = [
  {
    icon: '⏱',
    title: 'Real scheduling semantics',
    text: 'Cron schedules, data intervals, catch-up, max active runs and one run per logical date, the way Airflow does it.',
  },
  {
    icon: '↻',
    title: 'Retries that back off',
    text: 'Per-task retries with exponential backoff, timeouts and pools. Watch a flaky Spark join fail, wait 5 then 10 minutes, and recover.',
  },
  {
    icon: '⇤',
    title: 'Idempotent backfills',
    text: 'Backfill a date range safely: days that already succeeded are skipped, failed ones re-run only if you ask.',
  },
  {
    icon: '⚑',
    title: 'SLAs and trigger rules',
    text: 'all_success, all_done, one_failed and none_failed decide what runs after a failure; SLA misses are flagged live.',
  },
  {
    icon: '✚',
    title: 'A run doctor',
    text: 'Root cause vs blast radius, transient vs deterministic failures, flaky tasks, p95 vs timeout and the critical path, in plain English.',
  },
  {
    icon: '</>',
    title: 'DAG-as-code',
    text: 'Edit DAGs as YAML with validation (cycles, unknown upstreams, bad cron) and export a ready Apache Airflow 2 DAG.',
  },
];

const SCENARIOS = [
  { k: 'Catch-up', t: 'Open the app: four missed days of lakehouse_daily queue up, two run at a time.' },
  {
    k: 'Flaky task',
    t: 'engine_history_join hits a skewed key, fails, backs off and retries. The doctor explains why.',
  },
  {
    k: 'Chaos',
    t: 'Inject a failure into quality_gate: retries are skipped, downstream is blocked, notify_team still reports.',
  },
  { k: 'Backfill', t: 'Backfill the last week of September, then run it again and watch every day get skipped.' },
];
import './stage.css';
// Simple Icons 13.21.0, bundled locally under CC0.
const tools = [
  ['python', 'Python', 'Extract records'],
  ['apachespark', 'Apache Spark', 'Join engine data'],
  ['dbt', 'dbt', 'Build gold models'],
  ['apacheairflow', 'Apache Airflow', 'Export the DAG'],
];

function PipelineTools() {
  const [active, setActive] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(strip.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => setActive((active + 1) % tools.length), 2800);
    return () => window.clearTimeout(timer);
  }, [active, visible]);
  return (
    <div className="or-tools" ref={strip} role="group" aria-label="Pipeline tools">
      {tools.map(([id, name, role], i) => (
        <button
          key={id}
          aria-pressed={active === i}
          aria-label={name + ', ' + role}
          onPointerMove={(e) => {
            if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) setActive(i);
          }}
          onFocus={(e) => {
            if (e.currentTarget.matches(':focus-visible')) setActive(i);
          }}
          onClick={() => setActive(i)}
        >
          <img src={'./tools/' + id + '.svg'} alt="" width="26" height="26" />
          <span>
            <strong>{name}</strong>
            {role}
          </span>
        </button>
      ))}
    </div>
  );
}

export default function Landing() {
  const root = useRef<HTMLElement>(null);
  const [menu, setMenu] = useState(false);
  const [preview, setPreview] = useState(-1);
  const [feature, setFeature] = useState(0);
  useEffect(() => {
    const el = root.current!;
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          e.target.classList.toggle('visible', e.isIntersecting);
          if (e.target instanceof HTMLVideoElement) {
            if (e.isIntersecting) void e.target.play().catch(() => {});
            else e.target.pause();
          }
        }),
      { threshold: 0.1 },
    );
    el.querySelectorAll('.or-rise,.or-device video').forEach((x) => io.observe(x));
    const orbit = el.querySelector<HTMLElement>('.or-orbit')!;
    let frame = 0;
    const updateOrbit = () => {
      frame = 0;
      const { top, height } = orbit.getBoundingClientRect();
      const center = (top + height / 2) / window.innerHeight;
      const progress = Math.max(0, Math.min(1, (1.15 - center) / 0.65));
      orbit.style.setProperty('--spread', String(progress * progress * (3 - 2 * progress)));
    };
    const queueOrbit = () => {
      if (!frame) frame = requestAnimationFrame(updateOrbit);
    };
    updateOrbit();
    window.addEventListener('scroll', queueOrbit, { passive: true });
    window.addEventListener('resize', queueOrbit);
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(false);
      }
    };
    window.addEventListener('keydown', close);
    return () => {
      io.disconnect();
      window.removeEventListener('scroll', queueOrbit);
      window.removeEventListener('resize', queueOrbit);
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', close);
    };
  }, []);
  const scroll = (id: string) => {
    setMenu(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };
  return (
    <main ref={root} className="or-page">
      <nav className="or-nav" aria-label="Main">
        <button className="or-brand" onClick={() => scroll('opening')}>
          <Logo />
          Orchestra
        </button>
        <div className={menu ? 'or-links open' : 'or-links'}>
          <button onClick={() => scroll('features')}>Features</button>
          <button onClick={() => scroll('engine')}>Engine</button>
          <a href={GITHUB}>GitHub ↗</a>
        </div>
        <button className="or-menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
          {menu ? 'Close' : 'Menu'}
        </button>
        <a className="or-launch" href="#/app">
          Open scheduler ↗
        </a>
      </nav>
      <header
        id="opening"
        className="or-stage"
        onPointerMove={(e) => {
          const r = e.currentTarget;
          r.style.setProperty('--turn', (e.clientX / innerWidth - 0.5) * 5 + 'deg');
          r.style.setProperty('--glow', 20 + (e.clientX / innerWidth) * 55 + '%');
        }}
      >
        <div className="or-copy">
          <div className="or-eyebrow">Pipeline simulator</div>
          <h1>
            Pipelines you
            <br />
            <span>can watch run.</span>
          </h1>
          <p>Run a daily pipeline in your browser. Trace a failed task and watch it retry.</p>
          <button onClick={() => scroll('features')}>Explore the pipeline ↓</button>
        </div>
        <div className="or-device">
          <video
            src="./pipeline.mp4"
            poster="./pipeline.jpg"
            aria-label="Lakehouse pipeline ingesting data, retrying a failed join and completing successfully"
            autoPlay
            muted
            playsInline
            loop
            disablePictureInPicture
            disableRemotePlayback
          />
        </div>
        <PipelineTools />
      </header>
      <section className="or-about or-rise">
        <h2>
          Orchestra runs data pipelines on a simulated clock.{' '}
          <span>Skip ahead, trace a failure, or watch a retry recover.</span>
        </h2>
        <div>
          <a href="#/app">Try it yourself ↗</a>
        </div>
      </section>
      <section className="or-orbit">
        <div aria-hidden="true">
          {[21, 37, 58, 78, 97, 106, 116].map((s, i) => (
            <img key={s} src={'./frame' + s + '.jpg'} loading="lazy" alt="" style={{ animationDelay: -i * 4 + 's' }} />
          ))}
        </div>
        <h2>
          Break a pipeline
          <br />
          <span>on purpose.</span>
        </h2>
        <a className="or-launch" href="#/app">
          Open scheduler ↗
        </a>
      </section>
      <section id="features" className="or-sheet">
        <div className="or-label">
          01 / Features <span>lakehouse_daily</span>
        </div>
        <h2 className="or-rise">From schedule to recovery.</h2>
        <div className="or-two">
          <div className="or-preview-panel">
            <LiveRun />
            {[21, 37, 97, 58, 78, 106].map((frame, i) => (
              <img
                key={frame}
                alt=""
                loading="lazy"
                src={'./frame' + frame + '.jpg'}
                className={preview === i ? 'shown' : ''}
              />
            ))}
          </div>
          <div onPointerLeave={() => setPreview(-1)}>
            {FEATURES.map((f, i) => (
              <div key={f.title} className="or-row">
                <button
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setPreview(i);
                  }}
                  onFocus={(e) => {
                    if (e.currentTarget.matches(':focus-visible')) setPreview(i);
                  }}
                  onBlur={() => setPreview(-1)}
                  aria-expanded={feature === i}
                  onClick={() => {
                    const next = feature === i ? -1 : i;
                    setFeature(next);
                    setPreview(next);
                  }}
                >
                  {f.title}
                  <span aria-hidden="true">+</span>
                </button>
                <div aria-hidden={feature !== i}>
                  <p>{f.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section id="engine" className="or-sheet">
        <div className="or-label">
          02 / Scheduler heartbeat <span>One simulated minute</span>
        </div>
        <h2 className="or-rise">Inside the scheduler.</h2>
        <Heartbeat />
      </section>
      <section className="or-try">
        <h2 className="or-rise">
          Four experiments.
          <br />
          <span>One browser tab.</span>
        </h2>
        <div>
          {SCENARIOS.map((s, i) => (
            <a key={s.k} className="or-rise" href="#/app">
              <small>0{i + 1} ↗</small>
              <h3>{s.k}</h3>
              {s.t}
            </a>
          ))}
        </div>
        <a className="or-launch" href="#/app">
          Open scheduler ↗
        </a>
      </section>
      <footer>
        <a href="https://adityamalviya04692.github.io/Portfolio/">Aditya Malviya ↗</a>
        <a href={GITHUB}>GitHub · MIT ↗</a>
        <button onClick={() => scroll('opening')}>Back to top ↑</button>
      </footer>
      <div className="or-word" aria-hidden="true">
        <Logo className="or-footer-mark" />
        Orchestra
      </div>
    </main>
  );
}
const BEAT = [
  'Create runs for closed intervals',
  'Activate up to max_active_runs',
  'Finish attempts, schedule retries',
  'Apply trigger rules',
  'Start tasks within pools',
  'Flag SLAs, close runs',
];

function Heartbeat() {
  const [tick, setTick] = useState(0);
  const step = tick % BEAT.length;
  const [on, setOn] = useState(false);
  const [held, setHeld] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const scene = ref.current!;
    const size = new ResizeObserver(() => scene.style.setProperty('--scale', String(scene.clientWidth / 1520)));
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting));
    size.observe(scene);
    io.observe(scene);
    return () => {
      size.disconnect();
      io.disconnect();
    };
  }, []);
  useEffect(() => {
    if (!on || held) return;
    const id = setInterval(() => setTick((t) => t + 1), 1500);
    return () => clearInterval(id);
  }, [on, held]);
  function select(i: number) {
    setTick((t) => t + ((i - (t % BEAT.length) + BEAT.length) % BEAT.length));
  }
  return (
    <div className="beat">
      <div className="or-laptop" ref={ref} aria-hidden="true">
        <div className="or-photo">
          <div className="or-display">
            <div className="or-score">
              <Logo />
              Orchestra <small>0{step + 1} / 06</small>
            </div>
            <div className="beat-dial">
              <svg viewBox="0 0 220 220">
                <circle cx="110" cy="110" r="92" className="beat-track" />
                {BEAT.map((_, i) => {
                  const a = (i / BEAT.length) * Math.PI * 2 - Math.PI / 2;
                  return (
                    <circle
                      key={i}
                      cx={110 + Math.cos(a) * 92}
                      cy={110 + Math.sin(a) * 92}
                      r={i === step ? 9 : 6}
                      className={`beat-dot${i === step ? ' on' : ''}`}
                    />
                  );
                })}
                <g className="beat-hand" style={{ transform: `rotate(${(tick / BEAT.length) * 360}deg)` }}>
                  <line x1="110" y1="110" x2="110" y2="34" />
                  <circle cx="110" cy="110" r="7" />
                </g>
              </svg>
            </div>
            <strong key={step}>{BEAT[step]}</strong>
          </div>
        </div>
      </div>
      <ol className="beat-steps" onPointerLeave={() => setHeld(false)}>
        {BEAT.map((label, i) => (
          <li key={label} className={i === step ? 'on' : ''}>
            <button
              aria-pressed={step === i}
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse') {
                  setHeld(true);
                  select(i);
                }
              }}
              onClick={() => select(i)}
            >
              <i>{i + 1}</i>
              {label}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
