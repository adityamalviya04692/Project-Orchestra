import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Engine } from './engine/engine';
import { parseDag } from './engine/parse';
import { SAMPLES } from './engine/samples';
import { parseDate } from './engine/time';

/* One engine for the session. DAG sources are kept in localStorage so edits survive a refresh;
   the simulation itself restarts from the same moment each time (it is deterministic). */

export const START = parseDate('2026-10-06T01:45');
const KEY = 'orchestra-dags';

export function loadSources(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (Array.isArray(saved) && saved.every((s) => typeof s === 'string') && saved.length) return saved;
  } catch {
    /* private mode */
  }
  return SAMPLES;
}

export function saveSources(sources: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(sources));
  } catch {
    /* ignore */
  }
}

export function createEngine(sources = loadSources()): Engine {
  const e = new Engine(START);
  for (const s of sources) {
    const { dag } = parseDag(s);
    if (dag) e.setDag(dag);
  }
  return e;
}

export function useEngineVersion(e: Engine) {
  return useSyncExternalStore(e.subscribe, e.getVersion);
}

/** Drives the simulated clock: `speed` simulated minutes per real second. */
export function useClock(e: Engine, playing: boolean, speed: number) {
  const carry = useRef(0);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      carry.current += ((now - last) / 1000) * speed;
      last = now;
      const whole = Math.floor(carry.current);
      if (whole > 0) {
        carry.current -= whole;
        e.tick(Math.min(whole, 1440));
      }
    }, 100);
    return () => clearInterval(id);
  }, [e, playing, speed]);
}
