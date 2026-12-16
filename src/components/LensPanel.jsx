import { useCallback, useEffect, useId, useRef, useState } from 'react';
import SketchFrame from './SketchFrame.jsx';
import LensFrame from './LensFrame.jsx';
import { Elapsed } from './Jobs.jsx';
import AnnotationLayer from './AnnotationLayer.jsx';
import { isHypothesis, shownProgram, svgDataUrl, zoomBaseFor, zoomKeys, zoomOption } from '../lens.js';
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
  onCustomCard,
  onCustomZoomOption,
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
  // Play / pause for a lens that animates; the choice carries over to the next lens program.
  const [animated, setAnimated] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [error, setError] = useState(null);
  const captureRef = useRef(null);
  // Free-form annotation over the artwork, sent with the concern; and over the lens shown, sent with an edit or a zoom.
  const [marks, setMarks] = useState(session?.annotation?.marks || []);
  const [lensMarks, setLensMarks] = useState([]);
  const [lensSize, setLensSize] = useState(null);
  const lensSnapRef = useRef(null);
  const onLensSize = useCallback((w, h) => setLensSize([w, h]), []);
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
  const debugging = zoom?.mode === 'debug';
  const inspection = zoom?.source === 'artwork';
  const hypothesis = isHypothesis(zoom);
  const activeOption = zoomOption(zoom, zoom?.current);
  const causeKey = debugging ? zoomKeys(zoom.current)[0] : null;
  const cause = causeKey == null ? null : zoomOption(zoom, causeKey);
  // The mode of the next zoom: explore (choices on one aspect, coarse to fine) or debug (hypotheses for what looks wrong, then solutions).
  const [zoomMode, setZoomMode] = useState('explore');
  const program = shownProgram(built);
  const [zoomQuery, setZoomQuery] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(true);
  const pastZooms = built?.zoomHistory || [];
  const inInspection = inspection || pastZooms.some((z) => z.source === 'artwork');
  // What the artist set in each program (by its code), kept as it changes and restored whenever that program runs again:
  // leaving and revisiting a zoom, going back to the lens, or Original/compare.
  const savedStates = useRef(new Map());
  const onLensState = useCallback((text, code) => savedStates.current.set(code, text), []);

  // A new program (another card, or a repaired one) starts with its own tools, and without marks.
  useEffect(() => {
    setLensMarks([]);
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
    const saved = program?.code ? savedStates.current.get(program.code) ?? program.startState ?? null : null;
    if (!showLens || !captureRef.current) return saved;
    const c = await captureRef.current();
    if (c.state != null) savedStates.current.set(program.code, c.state);
    return c.state ?? saved;
  };
  // The marks drawn on the lens shown, with a frame of it (src/annotate.js), or null; sent once, then cleared.
  const takeLensAnnotation = async () => {
    if (!lensMarks.length || !lensSize) return null;
    setPreparing(true);
    try {
      const snap = lensSnapRef.current ? await lensSnapRef.current() : { error: 'the lens is not shown' };
      return await buildAnnotation(snap, lensMarks, lensSize, 'the lens (the artwork with the lens overlays)');
    } finally {
      setPreparing(false);
      setAnnotating(false);
      setLensMarks([]);
    }
  };
  const zoomTo = async () => {
    if (jobs.zoom || !program || hypothesis || preparing) return;
    const state = await captureState();
    onZoom(zoomQuery.trim(), state, false, await takeLensAnnotation(), zoomMode);
  };
  const pickAspect = async (aspect) => {
    if (jobs.zoom) return;
    onZoom(aspect.axis, zoom?.base?.state ?? (await captureState()), true, zoom?.annotation ?? null, 'explore');
  };
  // Picking an option builds it on the program of the choice above (with what the artist set there) and opens the finer level under it.
  const pickOption = async (key) => {
    if (!zoom || key === zoom.current) return;
    const base = zoomBaseFor(zoom, key);
    const currentState = await captureState();
    const state = debugging ? base.state : program?.code === base.code ? currentState : savedStates.current.get(base.code) ?? base.state ?? null;
    onZoomLevel(key, state);
  };
  // Editing the tools in words: options are laid out first (program.editOptions), and the one picked is built.
  // The program shown is changed (one undo); the base of a zoom is not edited.
  const [editRequest, setEditRequest] = useState('');
  const editOptions = program?.editOptions || null;
  const editJob = jobs.edit && (jobs.edit.meta.level ?? null) === (zoom ? zoom.current : null) ? jobs.edit : null;
  const canEdit = !!program && !hypothesis && !program.base && !jobs.edit && !jobs.editOptions && !preparing;
  const editTools = async () => {
    const request = editRequest.trim() || (lensMarks.length ? 'Change the tools for what I marked on the lens.' : '');
    if (!canEdit || !request) return;
    const state = await captureState();
    onEdit(request, tools, tool, state, await takeLensAnnotation());
    setEditRequest('');
  };
  // The artist's own option at a level: built on the same program as the other options there.
  const addOwnOption = async (parent, idea) => {
    const base = zoomBaseFor(zoom, parent ? `${parent}.new` : 'new');
    const state = debugging ? base.state : program?.code === base.code ? await captureState() : savedStates.current.get(base.code) ?? base.state ?? null;
    onCustomZoomOption(parent, idea, state);
  };
  const customJob = (parent) => (jobs.customOptions || []).find((j) => j.meta.zoomId === zoom?.id && j.meta.customAt === parent);
  const levelJob = (key) => jobs.levels.find((j) => j.meta.zoomId === zoom?.id && j.meta.level === key);
  const layoutJob = (key) => (jobs.zoomLevels || []).find((j) => j.meta.zoomId === zoom?.id && j.meta.parent === key);
  // The levels shown: the coarsest, then the one under each choice on the path to the option picked.
  const zoomRows = zoom ? ['', ...zoomKeys(zoom.current)] : [];
  const lvLabel = (depth) => (debugging ? (depth === 0 ? 'Cause' : 'Fix') : `LV ${depth + 1}`);
  const currentLevelJob = zoom ? levelJob(zoom.current) : null;

  const apply = async () => {
    if (!program || hypothesis || jobs.apply) return;
    const captured = compare || !captureRef.current ? { state: null, error: 'the lens is not running (Original view)' } : await captureRef.current();
    // Without the captured state the AI can only use the program's starting values, so what was set by hand would be lost.
    if (captured.error && !window.confirm(`The lens could not report what you set with its tools (${captured.error}).\nApply anyway, using the program's starting values?`)) return;
    onApply(captured);
  };

  const hint = tools.find((t) => t.id === tool)?.hint;
  const showLens = !!program && !compare;
  // On the artwork the marks go with the concern; on the lens, with the next edit or zoom.
  const canAnnotate = showLens ? !!lensSize : !!output && !!sketchSize;
  const shownMarks = showLens ? lensMarks : marks;
  // The source of what the stage shows: the lens program, or the artwork.
  const shownCode = showLens ? program.code : output?.code || '';
  const setShownMarks = showLens ? setLensMarks : setMarks;

  // A session restored from history (or a new inspect elsewhere) brings its own marks.
  useEffect(() => {
    setMarks(session?.annotation?.marks || []);
  }, [session?.annotation]);
  useEffect(() => {
    if (!canAnnotate) setAnnotating(false);
  }, [canAnnotate]);
  useEffect(() => setAnnotating(false), [showLens]);

  const inspect = async () => {
    if (preparing || jobs.ideas) return;
    let annotation = null;
    if (sketchSize && (marks.length || snapRef.current)) {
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

  const zoomPanel = zoom && !inspection && (
    <div className="lens-zoom">
      <div className="lens-zoom-head">
        <button className="ghost small lens-zoom-fold" onClick={() => setZoomOpen((o) => !o)} title={zoomOpen ? 'Fold the zoom panel' : 'Unfold the zoom panel'}>
          {zoomOpen ? '▾' : '▸'}
        </button>
        <span className="lens-label">{debugging ? 'debug' : 'zoom'}</span> <strong>{zoom.axis}</strong>
        {!zoomOpen && zoom.current != null && <span className="muted small">· {zoomKeys(zoom.current).map((k) => zoomOption(zoom, k)?.name).join(' › ')}</span>}
        <span className="spacer" />
        <button className="ghost small" onClick={onExitZoom}>
          {inInspection ? '← inspection' : '← back to lens'}
        </button>
      </div>
      {zoomOpen && (
        <div className="lens-zoom-body">
          {zoom.aspects?.length > 0 && (
            <>
              <div className="muted small">{debugging ? 'Which symptom?' : 'Zoom on which aspect?'}</div>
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
          {zoomRows.map((parent, depth) => {
            const level = zoom.options[parent];
            const picked = zoomKeys(zoom.current)[depth] ?? null;
            if (!level) {
              return layoutJob(parent) ? (
                <div key={parent} className="lens-zoom-row muted small">
                  <span className="lens-zoom-lv">{lvLabel(depth)}</span> {debugging ? 'looking for solutions…' : 'laying out finer choices…'} <Elapsed since={layoutJob(parent).started} />
                </div>
              ) : debugging && depth === 1 ? (
                <div key={parent} className="lens-zoom-row">
                  <span className="lens-zoom-lv">Fix</span>
                  <button className="small" onClick={() => onZoomLevel(parent, null, true)}>Find fixes</button>
                </div>
              ) : null;
            }
            if (!level.list.length && !debugging) {
              return depth > 0 ? (
                <div key={parent} className="lens-zoom-row muted small">
                  <span className="lens-zoom-lv">{lvLabel(depth)}</span> {debugging ? 'no solution found for this cause.' : 'nothing finer: this is the most detailed choice.'}
                </div>
              ) : null;
            }
            return (
              <div key={parent} className="lens-zoom-row">
                <span className="lens-zoom-lv">{lvLabel(depth)}</span>
                {!level.list.length && <span className="muted small">{depth === 0 ? 'No plausible cause found.' : 'No fix found for this cause.'}</span>}
                <div className="lens-zoom-levels" style={{ gridTemplateColumns: `repeat(${level.list.length + 1}, 1fr)` }}>
                  {level.list.map((o, i) => {
                    const key = parent ? `${parent}.${i}` : String(i);
                    const src = svgDataUrl(o.thumbnail);
                    return (
                      <button
                        key={key}
                        className={`lens-zoom-level ${key === zoom.current ? 'on' : key === picked ? 'path' : ''}`}
                        onClick={() => pickOption(key)}
                        onMouseEnter={() => onHover(o.node_ids)}
                        onMouseLeave={() => onHover(null)}
                        title={debugging ? (depth === 0 ? (zoom.built[key] ? 'Show what this cause does at runtime' : 'Inspect this possible cause and lay out solutions for it') : zoom.built[key] ? 'Show this fix' : 'Try this fix and shape it') : zoom.built[key] ? 'Show this choice' : 'Generate this choice and lay out finer ones under it'}
                      >
                        <span className="lens-zoom-thumb">{src ? <img src={src} alt="" /> : null}</span>
                        <span className="lens-zoom-name">
                          <span className={`lens-zoom-dot ${zoom.built[key] ? 'built' : levelJob(key) ? 'building' : ''}`} />
                          {o.name}
                          {(debugging ? picked == null : depth === 0 && zoom.current == null) && i === level.suggested && <span className="lens-zoom-rec">{debugging && depth === 0 ? '유력' : '추천'}</span>}
                        </span>
                        <span className="lens-zoom-sum">{o.summary}</span>
                      </button>
                    );
                  })}
                  <OwnChoice
                    className="lens-zoom-level lens-own"
                    placeholder={debugging ? (depth === 0 ? 'A cause you suspect…' : 'Your own fix…') : 'Your own choice at this level…'}
                    job={customJob(parent)}
                    onSubmit={(idea) => addOwnOption(parent, idea)}
                  />
                </div>
              </div>
            );
          })}
          {zoom.options['']?.list.length > 0 && zoom.current == null && <div className="muted small">{debugging ? 'Pick a possible cause to see it at work; solutions for it open under it.' : 'Pick a choice to generate it; finer choices open under it.'}</div>}
        </div>
      )}
    </div>
  );

  const lensControls = program && !hypothesis && !compare && (
    <>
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
        <button disabled={!canEdit || !(editRequest.trim() || lensMarks.length)} onClick={editTools} title="Change the lens tools as written (marks drawn on the lens go along)">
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
      {editOptions && (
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
      <div className="lens-zoombar">
        <span className="lens-zoom-mode">
          <button className={zoomMode === 'explore' ? 'on' : ''} onClick={() => setZoomMode('explore')} title="Explore: see one aspect and its alternatives, from coarse to fine">
            Explore
          </button>
          <button className={zoomMode === 'debug' ? 'on' : ''} onClick={() => setZoomMode('debug')} title="Debug: find why something looks wrong (hypotheses), then ways to fix it (solutions)">
            Debug
          </button>
        </span>
        <input
          value={zoomQuery}
          onChange={(e) => setZoomQuery(e.target.value)}
          placeholder={zoomMode === 'debug' ? 'What looks wrong? (optional) e.g. they all bunch up at the edge' : 'Zoom on… (optional) e.g. particle speed'}
          onKeyDown={(e) => {
            if (e.key === 'Enter') zoomTo();
          }}
          title={zoomMode === 'debug' ? "What looks wrong or unexplained. Leave empty to debug this lens's own concern." : "What to zoom on. Leave empty to zoom on this lens's own concern."}
        />
        <button
          disabled={!!jobs.zoom || !program || preparing}
          onClick={zoomTo}
          title={zoomMode === 'debug' ? 'Lay out possible causes of what you described (marks drawn on the lens go along)' : 'Move the lens to another level of abstraction (more concrete or more abstract, chosen for what you asked; marks drawn on the lens go along)'}
        >
          {zoomMode === 'debug' ? '⌕ Debug' : '⌕ Zoom'}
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
                <button className="ghost small" onClick={() => onRevisitZoom(z.id)} title={`Go back to this zoom as you left it${zoomOption(z, z.current) ? ` (“${zoomOption(z, z.current).name}”)` : ''}`}>
                  ↺ {z.mode === 'debug' ? 'debug: ' : ''}{z.axis || z.query || 'zoom'}
                  {zoomOption(z, z.current) ? <span className="muted"> · {zoomOption(z, z.current).name}</span> : null}
                </button>
                {z.source !== 'artwork' && (
                  <button className="ghost small" onClick={() => onForgetZoom(z.id)} title="Forget this zoom">
                    ×
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
      </div>
    </>
  );

  const inspectionChoices = (parent) => {
    const level = zoom.options[parent];
    const pending = layoutJob(parent);
    const custom = customJob(parent);
    const fix = parent !== '';
    const suggestion = (
      <OwnChoice
        key={parent}
        className="lens-own lens-inspection-suggestion"
        label={fix ? 'Suggest a fix' : 'Suggest a cause'}
        placeholder={fix ? 'How would you change this rule?' : 'What might be causing it?'}
        job={custom}
        rows={2}
        onSubmit={(idea) => addOwnOption(parent, idea)}
      />
    );
    return (
      <section className="lens-inspection-section" aria-label={fix ? 'Fix options' : 'Possible causes'}>
        <h3>{fix ? 'Fix' : 'Cause'}</h3>
        {fix && <p className="muted small">Options for {cause.name}</p>}
        {pending && <p className="muted small" role="status">Finding fixes… <Elapsed since={pending.started} /></p>}
        {!level && !pending && (
          <button className="small" onClick={() => onZoomLevel(parent, null, true)}>Find fixes</button>
        )}
        {level && (
          <>
            {!level.list.length && <p className="muted small">{fix ? 'No fix found for this cause.' : 'No plausible cause found.'}</p>}
            <div className="lens-inspection-choices">
              {level.list.map((option, i) => {
                const key = fix ? `${parent}.${i}` : String(i);
                return (
                  <InspectionChoice
                    key={key}
                    option={option}
                    selected={fix ? key === zoom.current : key === causeKey}
                    building={!!levelJob(key)}
                    onPick={() => pickOption(key)}
                    onHover={onHover}
                  />
                );
              })}
            </div>
            {suggestion}
          </>
        )}
      </section>
    );
  };

  const applyButton = (
    <button className="primary accent" onClick={apply} disabled={!!jobs.apply || !program}>
      {jobs.apply ? (
        <>Applying… <Elapsed since={jobs.apply.started} /></>
      ) : (
        'Apply to nodes'
      )}
    </button>
  );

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
          {output && (
            <div className="lens-toolbar">
              <button
                className={annotating ? 'on' : ''}
                disabled={!canAnnotate}
                onClick={() => setAnnotating((v) => !v)}
                title={showLens ? 'Draw and write on the lens to point at what your next edit or zoom is about (optional)' : 'Draw and write on the artwork to point at what your concern is about'}
              >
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
              {shownMarks.length > 0 && (
                <>
                  <span className="muted small">
                    {shownMarks.length} mark{shownMarks.length > 1 ? 's' : ''}
                    {showLens ? ' · sent with the next edit or zoom' : ''}
                  </span>
                  <button onClick={() => setShownMarks((m) => m.slice(0, -1))} title="Remove the last mark">
                    Undo
                  </button>
                  <button onClick={() => setShownMarks([])} title="Remove all marks">
                    Clear
                  </button>
                </>
              )}
              <button className={showCode ? 'on' : ''} onClick={() => setShowCode((v) => !v)} title={showLens ? 'Show the source of the lens program shown' : 'Show the source of the artwork'}>
                {'</>'} Code
              </button>
            </div>
          )}
          {program && (
            <div className="lens-toolbar">
              {tools.map((t) => (
                <button key={t.id} className={`lens-tool ${t.id === tool ? 'on' : ''}`} disabled={compare} onClick={() => setTool(t.id)} title={t.hint}>
                  {t.name}
                </button>
              ))}
              {!tools.length && <span className="muted small">waiting for the lens tools…</span>}
              <span className="spacer" />
              {animated && !compare && showLens && (
                <button className={`lens-play ${playing ? '' : 'on'}`} onClick={() => setPlaying((v) => !v)} title={playing ? 'Pause the animation' : 'Play the animation'}>
                  {playing ? '❚❚ Pause' : '▶ Play'}
                </button>
              )}
              <label className="lens-check" title="Show or hide the lens layer (overlays, ghosts, handles)">
                <input type="checkbox" checked={overlay} disabled={compare} onChange={(e) => setOverlay(e.target.checked)} /> lens layer
              </label>
              <button className={compare ? 'on' : ''} onClick={async () => {
                if (!compare) await captureState();
                setCompare(!compare);
              }} title="Show the current artwork without the lens">
                {compare ? 'Show preview' : 'Original'}
              </button>
            </div>
          )}
          {!inspection && lensControls}
          {!inspection && !compare && zoomPanel}
          <div className="lens-stage">
            {showLens ? (
              <LensFrame
                code={program.code}
                overlay={overlay}
                tool={tool}
                playing={playing}
                onAnim={(a) => setAnimated(a)}
                onTools={onTools}
                onFocus={onFocus}
                onError={onLensError}
                captureRef={captureRef}
                savedState={savedStates.current.get(program.code) ?? program.startState ?? null}
                onState={onLensState}
                onSize={onLensSize}
                snapRef={lensSnapRef}
                className="lens-frame"
              />
            ) : activeOption && !program && !compare ? (
              <div className="muted pad">
                {currentLevelJob ? 'Generating the preview…' : 'Preview unavailable.'}
                {!currentLevelJob && (
                  <div>
                    <button className="primary accent" onClick={() => onZoomLevel(zoom.current, null, true)}>
                      Retry preview
                    </button>
                  </div>
                )}
              </div>
            ) : output ? (
              <SketchFrame code={output.code} className="lens-frame" title="artwork" background="#f4f3ef" onSize={onSize} snapRef={snapRef} />
            ) : (
              <div className="muted pad">Generate the artwork first.</div>
            )}
            {showLens ? (
              <AnnotationLayer size={lensSize} marks={lensMarks} onChange={setLensMarks} active={annotating} mode={penMode} color={penColor} />
            ) : (
              output && <AnnotationLayer size={sketchSize} marks={marks} onChange={setMarks} active={annotating} mode={penMode} color={penColor} />
            )}
            {currentLevelJob && (
              <div className="lens-busy">
                building “{zoomOption(zoom, zoom.current)?.name}”… <Elapsed since={currentLevelJob.started} />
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
          {showCode && shownCode && (
            <div className="lens-code">
              <div className="row small muted">
                {showLens ? 'Lens program' : 'Artwork'} · {shownCode.split('\n').length} lines
                <span className="spacer" />
                <button className="ghost small" onClick={() => navigator.clipboard?.writeText(shownCode)} title="Copy the code">
                  Copy
                </button>
              </div>
              <textarea className="code" readOnly value={shownCode} spellCheck={false} />
            </div>
          )}
          {showLens && hint && <div className="lens-hint">{hint}</div>}
          {inspection && showLens && program.explanation && (
            <p className="lens-preview-note muted small">{program.explanation}</p>
          )}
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
          {inspection && lensControls && (
            <details className="lens-preview-controls">
              <summary>Edit tools or zoom</summary>
              <div className="lens-preview-controls-body">{lensControls}</div>
            </details>
          )}
        </div>

        <div className="lens-side">
          <div className="lens-concern">
            <textarea
              rows={3}
              placeholder="What would you like to change or understand? E.g. make the particles scatter as they flow."
              value={concern}
              onChange={(e) => setConcern(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing && (e.metaKey || e.ctrlKey) && canInspect) inspect();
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

          {inspection && (
            <div className="lens-inspection-results">
              <p className="lens-inspection-symptom">{zoom.axis}</p>
              {inspectionChoices('')}
              {cause && inspectionChoices(causeKey)}
              {activeOption && !hypothesis && <div className="lens-apply">{applyButton}</div>}
            </div>
          )}

          {card && !inspection && (
            <div className="lens-active">
              {!inInspection && (
                <button className="ghost small" onClick={onCloseCard}>
                  ← all cards
                </button>
              )}
              <div className="lens-card-title">{activeOption?.name ?? card.title}</div>
              {debugging && activeOption && (
                <>
                  <div className="small">{activeOption.summary}</div>
                  {!hypothesis && <div className="muted small">Cause · {zoomOption(zoom, zoomKeys(zoom.current)[0])?.name}</div>}
                  {activeOption.inspect && (
                    <div className="lens-line small">
                      <span className="lens-label">inspect</span> <strong>{activeOption.inspect.name}</strong> · {activeOption.inspect.shows}
                    </div>
                  )}
                  {activeOption.tools.map((t, i) => (
                    <div key={i} className="lens-line small">
                      <span className="lens-label">tool</span> <strong>{t.name}</strong> · {t.gesture} → {t.effect}
                    </div>
                  ))}
                </>
              )}
              {program?.explanation && <p className="small">{program.explanation}</p>}
              {!built && !jobs.build && (
                <button className="primary accent" onClick={() => onBuild(active)}>
                  Generate lens
                </button>
              )}
              {built && !hypothesis && (
                <div className="lens-apply">
                  {applyButton}
                  <div className="muted small">Changed nodes are forked: the originals stay in the palette, and the forks take their place on the canvas.</div>
                </div>
              )}
            </div>
          )}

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
              {session?.cards?.length > 0 && (
                <OwnChoice className="lens-card lens-own" placeholder="Describe your own card: what to see, and how to reshape it…" job={jobs.customCard} rows={2} onSubmit={onCustomCard} />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function InspectionChoice({ option, selected, building, onPick, onHover }) {
  const src = svgDataUrl(option.thumbnail);
  const tools = [
    option.inspect && { name: option.inspect.name, summary: option.inspect.shows },
    ...(option.tools || []).map(({ name, effect, gesture }) => ({ name, summary: effect || gesture })),
  ].filter((tool) => tool?.name);
  return (
    <button
      type="button"
      className="lens-inspection-choice"
      aria-pressed={selected}
      onClick={onPick}
      onMouseEnter={() => onHover(option.node_ids)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(option.node_ids)}
      onBlur={() => onHover(null)}
    >
      <span className="lens-inspection-thumb">{src && <img src={src} alt="" />}</span>
      <span className="lens-inspection-choice-text">
        <strong>{option.name}</strong>
        <span>{option.summary}</span>
        {building && <span role="status">Building preview…</span>}
      </span>
      {tools.length > 0 && (
        <span className="lens-inspection-card-tools">
          <span className="lens-inspection-card-tools-label">Tools</span>
          <span className="lens-inspection-card-tools-list">
            {tools.map(({ name, summary }, index) => (
              <span key={index}>
                <strong>{name}</strong>{summary && <> · {summary}</>}
              </span>
            ))}
          </span>
        </span>
      )}
    </button>
  );
}

// A card or option the artist describes in words; one is designed from it.
function OwnChoice({ className, label, placeholder, job, rows = 3, onSubmit }) {
  const inputId = useId();
  const [text, setText] = useState('');
  const submit = () => {
    const idea = text.trim();
    if (!idea || job) return;
    onSubmit(idea);
    setText('');
  };
  return (
    <div className={className}>
      {label && <label htmlFor={inputId}>{label}</label>}
      <textarea
        id={inputId}
        rows={rows}
        value={text}
        placeholder={placeholder}
        aria-label={label ? undefined : placeholder}
        disabled={!!job}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && submit()}
      />
      {job ? (
        <span className="muted small">
          making… <Elapsed since={job.started} />
        </span>
      ) : (
        <button className="small" disabled={!text.trim()} onClick={submit} title="Design one from what you wrote (⌘↵)">
          + Make
        </button>
      )}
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
      {(card.inspect || card.target) && (
        <div className="lens-line small">
          <span className="lens-label">target</span> <strong>{(card.inspect || card.target).name}</strong> — {(card.inspect || card.target).shows || card.target?.what}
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
