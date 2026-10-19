import { AnimatePresence, motion } from 'motion/react';
import type { EngineEvent } from '../engine/types';
import { fmt } from '../engine/time';

/* The scheduler's event stream: runs created, retries, failures, SLA misses. */

export default function EventFeed({ events, onPick }: { events: EngineEvent[]; onPick: (e: EngineEvent) => void }) {
  const recent = events.slice(-40).reverse();
  return (
    <ol className="feed" aria-live="polite">
      <AnimatePresence initial={false}>
        {recent.map((e) => (
          <motion.li
            key={e.id}
            layout="position"
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className={e.level}
            onClick={() => onPick(e)}
          >
            <time>{fmt(e.at, false)}</time>
            <span>
              <b>{e.dagId}</b> {e.text}
            </span>
          </motion.li>
        ))}
      </AnimatePresence>
    </ol>
  );
}
