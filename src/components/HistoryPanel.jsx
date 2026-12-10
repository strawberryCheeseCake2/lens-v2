import { useEffect, useMemo, useState } from 'react';
import { listLogs, readLog } from '../api.js';
import { canRestore, stateFromLog } from '../history.js';
import { formatSeconds } from './Jobs.jsx';

const TASK_NAMES = { plan: 'Design', thumbnail: 'Thumbnail', generate: 'Generate', repair: 'Fix error', check: 'Check', lens_ideas: 'Lens · inspect', lens_build: 'Lens · build', lens_repair: 'Lens · fix', lens_apply: 'Lens · apply' };

function when(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString() : d.toLocaleString();
}

// Every AI call in ai-logs/, newest first. Restoring loads the app as it was right after that call.
export default function HistoryPanel({ onRestore, onClose }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState('');

  const load = () => {
    setError(null);
    listLogs()
      .then(setList)
      .catch((e) => setError(e.message));
  };
  useEffect(load, []);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const shown = useMemo(() => {
    if (!list) return [];
    const q = query.trim().toLowerCase();
    return list.filter(
      (s) =>
        (showAll || s.ok) &&
        (!q || [s.prompt, s.title, s.label, s.file].some((t) => t && t.toLowerCase().includes(q)))
    );
  }, [list, showAll, query]);

  const restore = async (s) => {
    setBusy(s.file);
    setError(null);
    try {
      const entry = await readLog(s.file);
      const result = await stateFromLog(entry, list, readLog);
      onRestore(result, s.file);
    } catch (e) {
      setError(`${s.file}: ${e.message}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal history">
        <div className="modal-head">
          <strong>History</strong>
          <span className="muted">ai-logs/ — restore the app as it was right after a call</span>
          <button className="ghost" onClick={load}>
            Reload
          </button>
          <button className="ghost" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="history-filters">
          <input placeholder="Search prompt, title, label…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <label>
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> show failed / cancelled
          </label>
        </div>
        {error && <div className="history-error">{error}</div>}
        {!list && !error && <div className="muted pad">Loading…</div>}
        {list && !shown.length && <div className="muted pad">No logs.</div>}
        <div className="history-list">
          {shown.map((s) => {
            const restorable = canRestore(s);
            return (
              <div key={s.file} className={`history-row task-${s.task} ${s.ok ? '' : 'failed'}`}>
                <div className="history-main">
                  <div className="history-top">
                    <span className="history-task">{TASK_NAMES[s.task] || s.task}</span>
                    <span className="muted">{when(s.timestamp)}</span>
                    {s.duration_ms != null && <span className="muted">{formatSeconds(s.duration_ms)}</span>}
                    {!s.ok && <span className="history-status">{s.cancelled ? 'cancelled' : 'failed'}</span>}
                    {!s.has_state && restorable && (
                      <span className="muted" title="Older log without a state snapshot: rebuilt from the design log before it, or from the structure the call was sent">
                        no snapshot
                      </span>
                    )}
                  </div>
                  <div className="history-text">
                    {s.task === 'plan' ? (
                      <>
                        {s.title && <strong>{s.title} — </strong>}
                        {s.prompt}
                      </>
                    ) : (
                      s.label || s.prompt
                    )}
                  </div>
                </div>
                <button
                  onClick={() => restore(s)}
                  disabled={!restorable || !!busy}
                  title={restorable ? 'Load this state (the current one can be brought back)' : 'No design log before this one to rebuild from'}
                >
                  {busy === s.file ? 'Restoring…' : 'Restore'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
