import { useCallback, useEffect, useRef, useState } from 'react';
import SketchFrame from './SketchFrame.jsx';
import LensFrame from './LensFrame.jsx';
import { Elapsed } from './Jobs.jsx';
import AnnotationLayer from './AnnotationLayer.jsx';
import { svgDataUrl } from '../lens.js';
import { COLORS, buildAnnotation } from '../annotate.js';

// The lens workspace: a large canvas, a concern box, cards, and the built lens with its tools.
// Node highlighting in the graph is driven by the callbacks (hovered card, active tool, what the lens points at).
export default function LensPanel({
  presetName,
  output,
  session,
  jobs,
  nameOf,
  onInspect,
  onBuild,
  onOpenCard,
  onCloseCard,
  onApply,
  onRepair,
  onClose,
  onHover,
  onTool,
  onFocus,
}) {
  const [concern, setConcern] = useState(session?.concern || '');
  const [overlay, setOverlay] = useState(true);
  const [compare, setCompare] = useState(false);
  const [tools, setTools] = useState([]);
  const [tool, setTool] = useState(null);
  const [scope, setScope] = useState('preset');
  const [error, setError] = useState(null);
  const captureRef = useRef(null);
  // Free-form annotation over the artwork, sent with the concern.
  const [marks, setMarks] = useState(session?.annotation?.marks || []);
  const [annotating, setAnnotating] = useState(false);
  const [penMode, setPenMode] = useState('pen');
  const [penColor, setPenColor] = useState(COLORS[0].value);
  const [sketchSize, setSketchSize] = useState(null);
  const [preparing, setPreparing] = useState(false);
  const snapRef = useRef(null);
  const onSize = useCallback((w, h) => setSketchSize([w, h]), []);

  const active = session?.active ?? null;
  const card = active != null ? session.cards[active] : null;
  const built = active != null ? session.built[active] : null;

  // A new program (another card, or a repaired one) starts with its own tools.
  useEffect(() => {
    setTools([]);
    setTool(null);
    setError(null);
    setCompare(false);
    onFocus([]);
  }, [built?.code]);

  useEffect(() => {
    const t = tools.find((x) => x.id === tool);
    onTool(t ? t.node_ids : []);
  }, [tool, tools]);

  const onTools = useCallback((list, initial) => {
    setTools(list);
    setTool((cur) => (list.some((t) => t.id === cur) ? cur : initial));
  }, []);
  const onLensError = useCallback((m) => setError((prev) => prev || m), []);

  const apply = async () => {
    const captured = compare || !captureRef.current ? { state: null, error: 'the lens is not running (Original view)' } : await captureRef.current();
    // Without the captured state the AI can only use the program's starting values, so what was set by hand would be lost.
    if (captured.error && !window.confirm(`The lens could not report what you set with its tools (${captured.error}).\nApply anyway, using the program's starting values?`)) return;
    onApply(scope, captured);
  };

  const hint = tools.find((t) => t.id === tool)?.hint;
  const showLens = built && !compare;
  const canAnnotate = !showLens && !!output && !!sketchSize;

  // A session restored from history (or a new inspect elsewhere) brings its own marks.
  useEffect(() => {
    setMarks(session?.annotation?.marks || []);
  }, [session?.annotation]);
  useEffect(() => {
    if (!canAnnotate) setAnnotating(false);
  }, [canAnnotate]);

  const inspect = async () => {
    if (preparing || jobs.ideas) return;
    let annotation = null;
    if (marks.length && sketchSize) {
      setPreparing(true);
      try {
        const snap = snapRef.current ? await snapRef.current() : { error: 'the artwork is not shown' };
        annotation = await buildAnnotation(snap, marks, sketchSize);
      } finally {
        setPreparing(false);
      }
    }
    setAnnotating(false);
    onInspect(concern.trim() || 'What is going on where I marked the canvas?', annotation);
  };
  const canInspect = (concern.trim() || marks.length) && !jobs.ideas && !preparing && output;

  return (
    <div className="lens">
      <div className="lens-head">
        <strong>◎ Lens</strong>
        <span className="muted">{presetName}</span>
        <span className="spacer" />
        <button className="ghost" onClick={onClose} title="Close the lens">
          ×
        </button>
      </div>
      <div className="lens-body">
        <div className="lens-stage-col">
          {!showLens && output && (
            <div className="lens-toolbar">
              <button className={annotating ? 'on' : ''} disabled={!canAnnotate} onClick={() => setAnnotating((v) => !v)} title="Draw and write on the artwork to point at what your concern is about">
                ✎ Annotate
              </button>
              {annotating && (
                <>
                  <button className={penMode === 'pen' ? 'on' : ''} onClick={() => setPenMode('pen')} title="Freehand: circle, underline, draw arrows or paths">
                    Pen
                  </button>
                  <button className={penMode === 'text' ? 'on' : ''} onClick={() => setPenMode('text')} title="Click on the artwork to write a note">
                    Text
                  </button>
                  <span className="annot-colors">
                    {COLORS.map((c) => (
                      <button key={c.value} className={`annot-color ${penColor === c.value ? 'on' : ''}`} style={{ background: c.value }} onClick={() => setPenColor(c.value)} title={c.name} />
                    ))}
                  </span>
                </>
              )}
              <span className="spacer" />
              {marks.length > 0 && (
                <>
                  <span className="muted small">{marks.length} mark{marks.length > 1 ? 's' : ''}</span>
                  <button onClick={() => setMarks((m) => m.slice(0, -1))} title="Remove the last mark">
                    Undo
                  </button>
                  <button onClick={() => setMarks([])} title="Remove all marks">
                    Clear
                  </button>
                </>
              )}
            </div>
          )}
          {built && (
            <div className="lens-toolbar">
              {tools.map((t) => (
                <button key={t.id} className={`lens-tool ${t.id === tool ? 'on' : ''}`} disabled={compare} onClick={() => setTool(t.id)} title={t.hint}>
                  {t.name}
                </button>
              ))}
              {!tools.length && <span className="muted small">waiting for the lens tools…</span>}
              <span className="spacer" />
              <label className="lens-check" title="Show or hide the lens layer (overlays, ghosts, handles)">
                <input type="checkbox" checked={overlay} disabled={compare} onChange={(e) => setOverlay(e.target.checked)} /> lens layer
              </label>
              <button className={compare ? 'on' : ''} onClick={() => setCompare((v) => !v)} title="Show the current artwork without the lens">
                {compare ? 'Back to lens' : 'Original'}
              </button>
            </div>
          )}
          <div className="lens-stage">
            {showLens ? (
              <LensFrame
                code={built.code}
                overlay={overlay}
                tool={tool}
                onTools={onTools}
                onFocus={onFocus}
                onError={onLensError}
                captureRef={captureRef}
                className="lens-frame"
              />
            ) : output ? (
              <SketchFrame code={output.code} className="lens-frame" title="artwork" background="#f4f3ef" onSize={onSize} snapRef={snapRef} />
            ) : (
              <div className="muted pad">Generate the artwork first.</div>
            )}
            {!showLens && output && (
              <AnnotationLayer size={sketchSize} marks={marks} onChange={setMarks} active={annotating} mode={penMode} color={penColor} />
            )}
            {jobs.build && (
              <div className="lens-busy">
                building the lens… <Elapsed since={jobs.build.started} />
              </div>
            )}
          </div>
          {showLens && hint && <div className="lens-hint">{hint}</div>}
          {showLens && error && (
            <div className="lens-error">
              <pre>{error}</pre>
              <button onClick={() => onRepair(error)} disabled={!!jobs.repair}>
                {jobs.repair ? (
                  <>
                    Fixing… <Elapsed since={jobs.repair.started} />
                  </>
                ) : (
                  'Fix with AI'
                )}
              </button>
            </div>
          )}
        </div>

        <div className="lens-side">
          <div className="lens-concern">
            <textarea
              rows={3}
              placeholder="What do you want to look into? e.g. why the particles bunch up at the edges. Use ✎ Annotate to mark the artwork."
              value={concern}
              onChange={(e) => setConcern(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && canInspect) inspect();
              }}
            />
            <button className="primary" disabled={!canInspect} onClick={inspect}>
              {preparing ? (
                'Capturing…'
              ) : jobs.ideas ? (
                <>
                  Inspecting… <Elapsed since={jobs.ideas.started} />
                </>
              ) : (
                'Inspect'
              )}
            </button>
          </div>

          {card ? (
            <div className="lens-active">
              <button className="ghost small" onClick={onCloseCard}>
                ← all cards
              </button>
              <div className="lens-card-title">{card.title}</div>
              {built?.explanation && <p className="small">{built.explanation}</p>}
              {!built && !jobs.build && (
                <button className="primary accent" onClick={() => onBuild(active)}>
                  Generate lens
                </button>
              )}
              {built && (
                <div className="lens-apply">
                  <div className="scope">
                    <button className={scope === 'preset' ? 'on' : ''} onClick={() => setScope('preset')} title="Changes become overrides in this preset">
                      Only in “{presetName}”
                    </button>
                    <button className={scope === 'palette' ? 'on' : ''} onClick={() => setScope('palette')} title="Changes edit the palette defaults (every preset using them)">
                      Palette default
                    </button>
                  </div>
                  <button className="primary accent" onClick={apply} disabled={!!jobs.apply}>
                    {jobs.apply ? (
                      <>
                        Applying… <Elapsed since={jobs.apply.started} />
                      </>
                    ) : (
                      'Apply to nodes'
                    )}
                  </button>
                  <div className="muted small">The AI rewrites the affected nodes (and the output) from what you set with the tools.</div>
                </div>
              )}
            </div>
          ) : null}

          {session?.analysis && !card && <p className="lens-analysis">{session.analysis}</p>}
          {!card && (
            <div className="lens-cards">
              {(session?.cards || []).map((c, i) => (
                <LensCard
                  key={i}
                  card={c}
                  built={!!session.built[i]}
                  building={jobs.build?.meta.index === i}
                  anyBuilding={!!jobs.build}
                  nameOf={nameOf}
                  onEnter={() => onHover([...new Set([...c.node_ids, ...c.tools.flatMap((t) => t.node_ids)])])}
                  onLeave={() => onHover(null)}
                  onOpen={() => onOpenCard(i)}
                  onBuild={() => onBuild(i)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function LensCard({ card, built, building, anyBuilding, nameOf, onEnter, onLeave, onOpen, onBuild }) {
  const src = svgDataUrl(card.thumbnail);
  return (
    <div className="lens-card" onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <div className="lens-card-top">
        <div className="lens-thumb">{src ? <img src={src} alt="" /> : null}</div>
        <div className="lens-card-text">
          <div className="lens-card-title">{card.title}</div>
          <div className="small">{card.summary}</div>
        </div>
      </div>
      {card.inspect && (
        <div className="lens-line small">
          <span className="lens-label">inspect</span> <strong>{card.inspect.name}</strong> — {card.inspect.shows}
        </div>
      )}
      {card.tools.map((t, i) => (
        <div key={i} className="lens-line small">
          <span className="lens-label">tool</span> <strong>{t.name}</strong> — {t.gesture} → {t.effect}
        </div>
      ))}
      <div className="lens-nodes">
        {card.node_ids.map((id) => (
          <span key={id} className="lens-node-chip">
            {nameOf(id)}
          </span>
        ))}
      </div>
      <div className="row">
        {built ? (
          <button className="primary" onClick={onOpen}>
            Open lens
          </button>
        ) : (
          <button className="primary accent" onClick={onBuild} disabled={anyBuilding}>
            {building ? 'Building…' : 'Generate lens'}
          </button>
        )}
      </div>
    </div>
  );
}
