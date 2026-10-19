import { useEffect, useMemo, useState } from 'react';
import { parseDag } from '../engine/parse';
import { toAirflow } from '../engine/export';
import { describe } from '../engine/cron';

/* DAG-as-code: edit the YAML with live validation, apply it to the running scheduler, and see
   the equivalent Apache Airflow DAG. */

export default function CodeView({ source, onApply, onReset }: { source: string; onApply: (src: string) => void; onReset: () => void }) {
  const [text, setText] = useState(source);
  const [view, setView] = useState<'yaml' | 'airflow'>('yaml');
  const [copied, setCopied] = useState(false);
  useEffect(() => setText(source), [source]);
  const parsed = useMemo(() => parseDag(text), [text]);
  const dirty = text !== source;
  const airflow = useMemo(() => (parsed.dag ? toAirflow(parsed.dag) : ''), [parsed.dag]);
  const lines = (view === 'yaml' ? text : airflow).split('\n').length;
  const copy = () =>
    void navigator.clipboard?.writeText(view === 'yaml' ? text : airflow).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    });
  return (
    <div className="code">
      <div className="code-bar">
        <div className="seg small" role="tablist">
          <button role="tab" aria-selected={view === 'yaml'} onClick={() => setView('yaml')}>DAG YAML</button>
          <button role="tab" aria-selected={view === 'airflow'} onClick={() => setView('airflow')} disabled={!parsed.dag}>Airflow Python</button>
        </div>
        <span className={`status ${parsed.errors.length ? 'bad' : 'good'}`}>
          {parsed.errors.length ? `${parsed.errors.length} problem${parsed.errors.length > 1 ? 's' : ''}` : `valid · ${parsed.dag!.tasks.length} tasks · ${describe(parsed.dag!.schedule)}`}
        </span>
        <span className="spacer" />
        <button className="btn small ghost" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
        {view === 'yaml' && (
          <>
            <button className="btn small ghost" onClick={onReset} title="Restore the sample definition">Reset</button>
            <button className="btn small" disabled={!dirty || !!parsed.errors.length} onClick={() => onApply(text)}>Apply to scheduler</button>
          </>
        )}
      </div>
      {view === 'yaml' && parsed.errors.length > 0 && (
        <ul className="problems">
          {parsed.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <div className="editor">
        <pre className="gutter" aria-hidden="true">{Array.from({ length: lines }, (_, i) => i + 1).join('\n')}</pre>
        {view === 'yaml' ? (
          <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} aria-label="DAG YAML" />
        ) : (
          <pre className="readonly">{airflow}</pre>
        )}
      </div>
    </div>
  );
}
