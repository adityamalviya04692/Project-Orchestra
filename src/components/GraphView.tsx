import { useMemo } from 'react';
import { motion } from 'motion/react';
import type { DagRun, DagSpec } from '../engine/types';
import { STATE_COLOR, STATE_LABEL } from '../states';
import OpIcon from './OpIcon';
import { dur } from '../engine/time';

/* The DAG as a layered graph: columns are dependency depth, rows are ordered to keep edges
   short (one barycenter pass). Nodes take the state of the selected run; edges into running
   tasks animate, so you can watch work flow through the pipeline. */

const W = 196;
const H = 56;
const GX = 56;
const GY = 22;
const PAD = 18;

export function layout(dag: DagSpec) {
  const cols: string[][] = [];
  for (const id of dag.order) (cols[dag.layer[id]] ??= []).push(id);
  const row: Record<string, number> = {};
  cols.forEach((col, ci) => {
    if (ci > 0) {
      const score = (id: string) => {
        const ups = dag.tasks.find((t) => t.id === id)!.upstream;
        return ups.length ? ups.reduce((s, u) => s + row[u], 0) / ups.length : 0;
      };
      col.sort((a, b) => score(a) - score(b));
    }
    col.forEach((id, i) => (row[id] = i));
  });
  const tallest = Math.max(...cols.map((c) => c.length));
  const pos: Record<string, { x: number; y: number }> = {};
  cols.forEach((col, ci) => {
    const offset = ((tallest - col.length) * (H + GY)) / 2;
    col.forEach((id, i) => (pos[id] = { x: PAD + ci * (W + GX), y: PAD + offset + i * (H + GY) }));
  });
  return { pos, width: PAD * 2 + cols.length * W + (cols.length - 1) * GX, height: PAD * 2 + tallest * H + (tallest - 1) * GY };
}

export default function GraphView({ dag, run, selected, onSelect }: { dag: DagSpec; run?: DagRun; selected?: string; onSelect: (taskId: string) => void }) {
  const spec = run?.dag ?? dag;
  const { pos, width, height } = useMemo(() => layout(spec), [spec]);
  return (
    <div className="graph-wrap">
      <svg className="graph" viewBox={`0 0 ${width} ${height}`} style={{ width: `max(100%, ${Math.round(width * 0.82)}px)`, maxWidth: width, aspectRatio: `${width} / ${height}` }} role="img" aria-label={`Graph of ${spec.id}`}>
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0 10 5 0 10z" fill="var(--edge)" />
          </marker>
        </defs>
        {spec.tasks.flatMap((t) =>
          t.upstream.map((u) => {
            const a = pos[u];
            const b = pos[t.id];
            const x1 = a.x + W;
            const y1 = a.y + H / 2;
            const x2 = b.x - 4;
            const y2 = b.y + H / 2;
            const mx = (x1 + x2) / 2;
            const live = run?.tasks[t.id]?.state === 'running' || run?.tasks[t.id]?.state === 'queued';
            const done = run?.tasks[u]?.state === 'success';
            return (
              <path
                key={`${u}-${t.id}`}
                d={`M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`}
                className={`edge${live ? ' live' : ''}${done ? ' done' : ''}`}
                markerEnd="url(#arrow)"
              />
            );
          }),
        )}
        {spec.tasks.map((t) => {
          const p = pos[t.id];
          const ti = run?.tasks[t.id];
          const state = ti?.state ?? 'none';
          const last = ti?.attempts.at(-1);
          const took = last ? (last.end ?? last.plannedEnd) - last.start : 0;
          return (
            <g
              key={t.id}
              className={`node state-${state}${selected === t.id ? ' selected' : ''}`}
              transform={`translate(${p.x} ${p.y})`}
              onClick={() => onSelect(t.id)}
              role="button"
              tabIndex={0}
              aria-label={`${t.id}: ${STATE_LABEL[state]}`}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(t.id)}
            >
              <rect className="node-box" width={W} height={H} rx="12" />
              <motion.rect
                className="node-state"
                x="0"
                y="0"
                width="5"
                height={H}
                rx="2.5"
                initial={false}
                animate={{ fill: STATE_COLOR[state] === 'transparent' ? 'var(--line-2)' : STATE_COLOR[state] }}
                transition={{ duration: 0.35 }}
              />
              {state === 'running' && <rect className="node-pulse" width={W} height={H} rx="12" />}
              <foreignObject x="14" y="0" width={W - 22} height={H}>
                <div className="node-body">
                  <span className="node-icon">
                    <OpIcon op={t.operator} size={15} />
                  </span>
                  <span className="node-text">
                    <b title={t.id}>{t.id}</b>
                    <small>
                      {STATE_LABEL[state]}
                      {ti && ti.tries > 1 ? ` · try ${ti.tries}` : ''}
                      {took && state !== 'none' ? ` · ${dur(took)}` : ''}
                    </small>
                  </span>
                </div>
              </foreignObject>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
