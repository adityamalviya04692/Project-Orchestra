import { useEffect, useRef, useState } from 'react';
import type { BackfillResult, Engine } from '../engine/engine';
import { fmtDay, parseDate } from '../engine/time';

/* Backfill a date range. Idempotent by logical date: days that already succeeded are skipped;
   failed days are re-run only if asked. */

export default function BackfillDialog({ engine, dagId, open, onClose }: { engine: Engine; dagId: string; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [from, setFrom] = useState('2026-09-24');
  const [to, setTo] = useState('2026-09-30');
  const [rerun, setRerun] = useState(true);
  const [result, setResult] = useState<BackfillResult | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setResult(null);
      setTo(fmtDay(engine.clock - 1440));
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open, engine]);
  const a = parseDate(from);
  const b = parseDate(to);
  const valid = Number.isFinite(a) && Number.isFinite(b) && a <= b && b - a <= 366 * 1440;
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose} aria-labelledby="bf-title">
      <h2 id="bf-title">Backfill {dagId}</h2>
      <p>Creates one run per schedule interval in the range. Days that already succeeded are skipped, so running the same backfill twice is safe.</p>
      <div className="row">
        <label>From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      <label className="check"><input type="checkbox" checked={rerun} onChange={(e) => setRerun(e.target.checked)} /> Re-run days that failed</label>
      {result && (
        <p className="result">
          <b>{result.created}</b> runs created · <b>{result.cleared}</b> re-run · <b>{result.skipped}</b> skipped (already done)
        </p>
      )}
      <div className="dialog-actions">
        <button className="btn ghost" onClick={onClose}>{result ? 'Done' : 'Cancel'}</button>
        <button className="btn" disabled={!valid} onClick={() => setResult(engine.backfill(dagId, a, b, rerun))}>Start backfill</button>
      </div>
    </dialog>
  );
}
