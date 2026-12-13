import { useCallback, useEffect, useRef, useState } from 'react';
import SketchFrame from './SketchFrame.jsx';
import LensFrame from './LensFrame.jsx';
import { Elapsed } from './Jobs.jsx';
import AnnotationLayer from './AnnotationLayer.jsx';
import { shownProgram, svgDataUrl } from '../lens.js';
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
  onZoom,
  onZoomLevel,
  onExitZoom,
  onRevisitZoom,
  onForgetZoom,
  onEdit,
  onUndoEdit,
  onEditPick,
  onEditDismiss,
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
  // Semantic zoom: the program shown is the current level's when zoomed (null while that level is being built).
  const zoom = built?.zoom || null;
  const program = shownProgram(built);
  const [zoomQuery, setZoomQuery] = useState('');
  const [zoomOpen, setZoomOpen] = useState(true);
  const pastZooms = built?.zoomHistory || [];
  const [sliderValue, setSliderValue] = useState(zoom?.current ?? zoom?.suggested ?? 0);
  const sliderTimer = useRef(null);
  // What the artist set in each program (by its code), kept as it changes and restored whenever that program runs again:
  // leaving and revisiting a zoom, going back to the lens, or Original/compare.
  const savedStates = useRef(new Map());
  const onLensState = useCallback((text, code) => savedStates.current.set(code, text), []);

  // A new program (another card, or a repaired one) starts with its own tools.
  useEffect(() => {
    setTools([]);
    setTool(null);
    setError(null);
    setCompare(false);
    onFocus([]);
  }, [program?.code]);

  useEffect(() => {
    const t = tools.find((x) => x.id === tool);
    onTool(t ? t.node_ids : []);
  }, [tool, tools]);

  const onTools = useCallback((list, initial) => {
    setTools(list);
    setTool((cur) => (list.some((t) => t.id === cur) ? cur : initial));
  }, []);
  const onLensError = useCallback((m) => setError((prev) => prev || m), []);

  // What the artist has set in the program shown (capture() JSON text), carried into a zoom; null when not readable.
  const captureState = async () => {
    const saved = program?.code ? savedStates.current.get(program.code) ?? null : null;
    if (!showLens || !captureRef.current) return saved;
    const c = await captureRef.current();
    return c.state ?? saved;
  };
  const zoomTo = async () => {
    if (jobs.zoom || !program) return;
    onZoom(zoomQuery.trim(), await captureState());
  };
  const pickAspect = async (aspect) => {
    if (jobs.zoom) return;
    onZoom(aspect.axis, zoom?.base?.state ?? (await captureState()), true);
  };
  const pickLevel = async (level) => {
    setSliderValue(level);
    if (!zoom || level === zoom.current) return;
    onZoomLevel(level, await captureState());
  };
  // Until the artist picks a level the slider rests on the recommended one; nothing is built before a pick.
  useEffect(() => {
    clearTimeout(sliderTimer.current);
    setSliderValue(zoom?.current ?? zoom?.suggested ?? 0);
  }, [zoom?.id, zoom?.current]);
  // Dragging the slider passes through levels; only the one it rests on is picked (and built if needed).
  const onSlide = (level) => {
    setSliderValue(level);
    clearTimeout(sliderTimer.current);
    sliderTimer.current = setTimeout(() => pickLevel(level), 450);
  };
  // Editing the tools in words: options are laid out first (program.editOptions), and the one picked is built.
  // The program shown is changed (one undo); the base of a zoom is not edited.
  const [editRequest, setEditRequest] = useState('');
  const editOptions = program?.editOptions || null;
  const editJob = jobs.edit && (jobs.edit.meta.level ?? null) === (zoom ? zoom.current : null) ? jobs.edit : null;
  const canEdit = !!program && !program.base && !jobs.edit && !jobs.editOptions;
  const editTools = async () => {
    const request = editRequest.trim();
    if (!canEdit || !request) return;
    onEdit(request, tools, tool, await captureState());
    setEditRequest('');
  };
  const levelJob = (i) => jobs.levels.find((j) => j.meta.zoomId === zoom?.id && j.meta.level === i);
  const currentLevelJob = zoom ? levelJob(zoom.current) : null;

  const apply = async () => {
    const captured = compare || !captureRef.current ? { state: null, error: 'the lens is not running (Original view)' } : await captureRef.current();
    // Without the captured state the AI can only use the program's starting values, so what was set by hand would be lost.
    if (captured.error && !window.confirm(`The lens could not report what you set with its tools (${captured.error}).\nApply anyway, using the program's starting values?`)) return;
    onApply('fork', captured);
  };

  const hint = tools.find((t) => t.id === tool)?.hint;
  const showLens = !!program && !compare;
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
          {built && !compare && (
            <div className="lens-editbar">
              <input
                value={editRequest}
                onChange={(e) => setEditRequest(e.target.value)}
                disabled={!program || program.base}
                placeholder={
                  program?.base
                    ? 'Pick a zoom level to edit its tools'
                    : `Change the tools… e.g. ${tools.find((t) => t.id === tool)?.name ? `make “${tools.find((t) => t.id === tool).name}” finer` : 'add a tool that…'}`
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) editTools();
                }}
                title="Say how the tools should change: what one shows or does, a tool to add or remove. The selected tool is sent along."
              />
              <button disabled={!canEdit || !editRequest.trim()} onClick={editTools} title="Change the lens tools as written">
                ✎ Edit tools
              </button>
              {program?.prev && !editJob && (
                <button className="ghost small" onClick={onUndoEdit} title="Go back to the tools before the last edit">
                  ↶ Undo edit
                </button>
              )}
              {jobs.editOptions && (
                <span className="muted small">
                  thinking of options… <Elapsed since={jobs.editOptions.started} />
                </span>
              )}
            </div>
          )}
          {editOptions && !compare && (
            <div className="lens-zoom">
              <div className="lens-zoom-head">
                <span className="lens-label">edit</span> <strong>{editOptions.vars.request}</strong>
                <span className="spacer" />
                <button className="ghost small" onClick={onEditDismiss} disabled={!!editJob} title="Keep the tools as they are">
                  × cancel
                </button>
              </div>
              <div className="lens-zoom-levels" style={{ gridTemplateColumns: `repeat(${editOptions.options.length}, 1fr)` }}>
                {editOptions.options.map((o, i) => {
                  const src = svgDataUrl(o.thumbnail);
                  const building = editJob?.meta.optionsId === editOptions.id && editJob.meta.option === i;
                  return (
                    <button
                      key={i}
                      className={`lens-zoom-level ${i === editOptions.picked ? 'on' : ''}`}
                      onClick={() => onEditPick(i)}
                      disabled={!!editJob}
                      title="Generate this change"
                    >
                      <span className="lens-zoom-thumb">{src ? <img src={src} alt="" /> : null}</span>
                      <span className="lens-zoom-name">
                        <span className={`lens-zoom-dot ${building ? 'building' : ''}`} />
                        {o.name}
                        {i === editOptions.suggested && <span className="lens-zoom-rec">추천</span>}
                      </span>
                      <span className="lens-zoom-sum">{o.summary}</span>
                    </button>
                  );
                })}
              </div>
              {!editJob && <div className="muted small">Pick one to generate it.</div>}
            </div>
          )}
          {built && !compare && (
            <div className="lens-zoombar">
              <input
                value={zoomQuery}
                onChange={(e) => setZoomQuery(e.target.value)}
                placeholder="Zoom on… (optional) e.g. particle speed"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') zoomTo();
                }}
                title="What to zoom on. Leave empty to zoom on this lens's own concern."
              />
              <button disabled={!!jobs.zoom || !program} onClick={zoomTo} title="Move the lens to another level of abstraction (more concrete or more abstract, chosen for what you asked)">
                ⌕ Zoom
              </button>
              {jobs.zoom && (
                <span className="muted small">
                  zooming… <Elapsed since={jobs.zoom.started} />
                </span>
              )}
              {pastZooms.length > 0 && (
                <div className="lens-zoom-past">
                  <span className="muted small">past zooms</span>
                  {pastZooms.map((z) => (
                    <span key={z.id} className="lens-zoom-chip">
                      <button className="ghost small" onClick={() => onRevisitZoom(z.id)} title={`Go back to this zoom as you left it${z.current != null && z.levels[z.current] ? ` (level “${z.levels[z.current].name}”)` : ''}`}>
                        ↺ {z.axis || z.query || 'zoom'}
                        {z.current != null && z.levels[z.current] ? <span className="muted"> · {z.levels[z.current].name}</span> : null}
                      </button>
                      <button className="ghost small" onClick={() => onForgetZoom(z.id)} title="Forget this zoom">
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
          {zoom && !compare && (
            <div className="lens-zoom">
              <div className="lens-zoom-head">
                <button className="ghost small lens-zoom-fold" onClick={() => setZoomOpen((o) => !o)} title={zoomOpen ? 'Fold the zoom panel' : 'Unfold the zoom panel'}>
                  {zoomOpen ? '▾' : '▸'}
                </button>
                <span className="lens-label">zoom</span> <strong>{zoom.axis}</strong>
                {!zoomOpen && zoom.current != null && zoom.levels[zoom.current] && <span className="muted small">· {zoom.levels[zoom.current].name}</span>}
                <span className="spacer" />
                <button className="ghost small" onClick={onExitZoom} title="Go back to the card's lens; this zoom is kept under past zooms">
                  ← back to lens
                </button>
              </div>
              {zoomOpen && (
              <>
              {zoom.aspects?.length > 0 && (
                <>
                  <div className="muted small">Zoom on which aspect?</div>
                  <div className="lens-zoom-levels" style={{ gridTemplateColumns: `repeat(${zoom.aspects.length}, 1fr)` }}>
                    {zoom.aspects.map((a, i) => {
                      const src = svgDataUrl(a.thumbnail);
                      return (
                        <button key={i} className="lens-zoom-level" disabled={!!jobs.zoom} onClick={() => pickAspect(a)} title="Zoom on this aspect">
                          <span className="lens-zoom-thumb">{src ? <img src={src} alt="" /> : null}</span>
                          <span className="lens-zoom-name">{a.axis}</span>
                          <span className="lens-zoom-sum">{a.summary}</span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
              {zoom.levels.length > 0 && (
              <>
              <div className="lens-zoom-slider">
                <span className="muted small">overview</span>
                <input
                  type="range"
                  className={zoom.current == null ? 'unpicked' : ''}
                  min={0}
                  max={Math.max(0, zoom.levels.length - 1)}
                  step={1}
                  value={sliderValue}
                  onChange={(e) => onSlide(Number(e.target.value))}
                />
                <span className="muted small">detail</span>
              </div>
              <div className="lens-zoom-levels" style={{ gridTemplateColumns: `repeat(${zoom.levels.length}, 1fr)` }}>
                {zoom.levels.map((l, i) => {
                  const src = svgDataUrl(l.thumbnail);
                  return (
                    <button
                      key={i}
                      className={`lens-zoom-level ${i === zoom.current ? 'on' : ''} ${zoom.current == null && i === sliderValue ? 'aim' : ''}`}
                      onClick={() => pickLevel(i)}
                      title={zoom.built[i] ? 'Show this level' : 'Generate this level'}
                    >
                      <span className="lens-zoom-thumb">{src ? <img src={src} alt="" /> : null}</span>
                      <span className="lens-zoom-name">
                        <span className={`lens-zoom-dot ${zoom.built[i] ? 'built' : levelJob(i) ? 'building' : ''}`} />
                        {l.name}
                        {i === zoom.suggested && <span className="lens-zoom-rec">추천</span>}
                      </span>
                      <span className="lens-zoom-sum">{l.summary}</span>
                    </button>
                  );
                })}
              </div>
              </>
              )}
              {zoom.levels.length > 0 && zoom.current == null && <div className="muted small">Pick a level to generate it.</div>}
              </>
              )}
            </div>
          )}
          <div className="lens-stage">
            {showLens ? (
              <LensFrame
                code={program.code}
                overlay={overlay}
                tool={tool}
                onTools={onTools}
                onFocus={onFocus}
                onError={onLensError}
                captureRef={captureRef}
                savedState={savedStates.current.get(program.code) ?? null}
                onState={onLensState}
                className="lens-frame"
              />
            ) : zoom && !program && !compare ? (
              <div className="muted pad">
                {currentLevelJob ? 'Generating this zoom level…' : 'This zoom level is not generated yet.'}
                {!currentLevelJob && (
                  <div>
                    <button className="primary accent" onClick={() => onZoomLevel(zoom.current, null, true)}>
                      Generate this level
                    </button>
                  </div>
                )}
              </div>
            ) : output ? (
              <SketchFrame code={output.code} className="lens-frame" title="artwork" background="#f4f3ef" onSize={onSize} snapRef={snapRef} />
            ) : (
              <div className="muted pad">Generate the artwork first.</div>
            )}
            {!showLens && output && (
              <AnnotationLayer size={sketchSize} marks={marks} onChange={setMarks} active={annotating} mode={penMode} color={penColor} />
            )}
            {currentLevelJob && (
              <div className="lens-busy">
                building “{zoom.levels[zoom.current].name}”… <Elapsed since={currentLevelJob.started} />
              </div>
            )}
            {editJob && showLens && (
              <div className="lens-busy">
                editing the tools: “{(editOptions?.options[editJob.meta.option]?.name || editJob.meta.request).slice(0, 40)}”… <Elapsed since={editJob.started} />
              </div>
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
              {zoom && zoom.current != null && zoom.levels[zoom.current] && (
                <div className="small">
                  <span className="lens-label">zoom level</span> <strong>{zoom.levels[zoom.current].name}</strong>
                </div>
              )}
              {program?.explanation && <p className="small">{program.explanation}</p>}
              {!built && !jobs.build && (
                <button className="primary accent" onClick={() => onBuild(active)}>
                  Generate lens
                </button>
              )}
              {built && (
                <div className="lens-apply">
                  <button className="primary accent" onClick={apply} disabled={!!jobs.apply || !program}>
                    {jobs.apply ? (
                      <>
                        Applying… <Elapsed since={jobs.apply.started} />
                      </>
                    ) : (
                      'Apply to nodes'
                    )}
                  </button>
                  <div className="muted small">Changed nodes are forked: the originals stay in the palette, and the forks take their place in “{presetName}”.</div>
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
                  onEnter={() => onHover([...new Set([...c.node_ids, ...c.tools.flatMap((t) => t.node_ids)])], i)}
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
        {card.node_ids
          .filter((id) => !(card.new_nodes || []).some((n) => n.id === id))
          .map((id) => (
            <span key={id} className="lens-node-chip">
              {nameOf(id)}
            </span>
          ))}
      </div>
      {card.new_nodes?.length > 0 && (
        <div className="lens-card-new" title="Shown faintly in the graph; added only if you apply the lens">
          {card.new_nodes.map((n) => (
            <span key={n.id}>+ {n.name}</span>
          ))}
        </div>
      )}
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
