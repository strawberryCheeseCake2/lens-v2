import { useCallback, useEffect, useState } from 'react';
import SketchFrame from './SketchFrame.jsx';
import { Elapsed } from './Jobs.jsx';

export default function OutputPanel({ presetName, output, size, onSize, canGenerate, generatingJob, onGenerate, repairingJob, onRepair, onCodeEdit }) {
  const [errors, setErrors] = useState([]);
  const [runKey, setRunKey] = useState(0);
  const [draft, setDraft] = useState(output?.code || '');
  const [showCode, setShowCode] = useState(false);

  useEffect(() => {
    setDraft(output?.code || '');
    setErrors([]);
  }, [output?.code]);

  const onError = useCallback((m) => setErrors((prev) => (prev.includes(m) || prev.length > 20 ? prev : [...prev, m])), []);
  const restart = () => {
    setErrors([]);
    setRunKey((k) => k + 1);
  };

  const download = () => {
    const blob = new Blob([output.code], { type: 'text/javascript' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'sketch.js';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="output">
      <div className="row wrap">
        <strong className="out-title">{presetName}</strong>
        <button className="primary" onClick={onGenerate} disabled={!canGenerate || !!generatingJob}>
          {generatingJob ? (
            <>
              Generating… <Elapsed since={generatingJob.started} />
            </>
          ) : output ? (
            'Regenerate'
          ) : (
            'Generate'
          )}
        </button>
        <label className="inline">
          W <input type="number" value={size.w} min={50} max={4000} onChange={(e) => onSize({ ...size, w: +e.target.value || 0 })} />
        </label>
        <label className="inline">
          H <input type="number" value={size.h} min={50} max={4000} onChange={(e) => onSize({ ...size, h: +e.target.value || 0 })} />
        </label>
        {output && <button onClick={restart}>Restart</button>}
        {output && <button onClick={download}>Download .js</button>}
      </div>

      {!output && <p className="muted">Review this preset's structure, then press Generate. Each preset keeps its own output.</p>}

      {output && (
        <>
          <div className="stage">
            <SketchFrame code={output.code} runKey={runKey} onError={onError} className="stage-frame" title="artwork" />
          </div>
          {errors.length > 0 && (
            <div className="errors">
              <div className="row">
                <strong>Runtime errors</strong>
                <button onClick={() => onRepair(errors.join('\n'))} disabled={!!repairingJob}>
                  {repairingJob ? (
                    <>
                      Fixing… <Elapsed since={repairingJob.started} />
                    </>
                  ) : (
                    'Fix with AI'
                  )}
                </button>
              </div>
              <pre>{errors.join('\n')}</pre>
            </div>
          )}
          {output.notes && (
            <div className="notes">
              <strong>Notes</strong>
              <p>{output.notes}</p>
            </div>
          )}
          <div className="row">
            <button onClick={() => setShowCode((v) => !v)}>{showCode ? 'Hide code' : 'Show code'}</button>
            {showCode && draft !== output.code && (
              <>
                <button className="primary" onClick={() => onCodeEdit(draft)}>
                  Run edited code
                </button>
                <button onClick={() => setDraft(output.code)}>Revert</button>
              </>
            )}
          </div>
          {showCode && <textarea className="code big" value={draft} onChange={(e) => setDraft(e.target.value)} spellCheck={false} />}
        </>
      )}
    </div>
  );
}
