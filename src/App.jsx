import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import GraphView from './components/GraphView.jsx';
import Inspector from './components/Inspector.jsx';
import OutputPanel from './components/OutputPanel.jsx';
import PalettePanel from './components/PalettePanel.jsx';
import { callTask } from './api.js';
import JobsBar, { Elapsed } from './components/Jobs.jsx';
import MiniPreview from './components/MiniPreview.jsx';
import IssuesPanel from './components/IssuesPanel.jsx';
import HistoryPanel from './components/HistoryPanel.jsx';
import LensPanel from './components/LensPanel.jsx';
import { applyLensResult, lensesOf, withoutLens, cardIds, renameNodeMarks, savedLensOf, sessionFromSaved, cardForLLM, newEditOptions, newLensSession, newZoom, stashZoom, revisitZoom, forgetZoom, updateZoom, zoomLevel, zoomOption, zoomKeys, zoomParent, zoomBaseFor, normalizeCards, shownCardForLLM, shownProgram, updateBuilt } from './lens.js';
import {
  PRESET_COUNT,
  emptyPlan,
  normalizePlan,
  blankPreset,
  findMaterial,
  resolvePreset,
  presetEntry,
  cleanOverride,
  applyAlternative,
  structureForLLM,
  designForLLM,
  stripNode,
  newMaterialId,
  addToPreset,
  addLink,
  removeLink,
  removeFromPreset,
  presetHas,
} from './structure.js';

const STORE_KEY = 'dorin-state-v3';

function loadState() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY)) || {};
  } catch {
    return {};
  }
}

export default function App() {
  const saved = useRef(loadState()).current;
  const [prompt, setPrompt] = useState(saved.prompt || '');
  const [plan, setPlan] = useState(saved.plan || emptyPlan());
  const [activeId, setActiveId] = useState(saved.activeId || saved.plan?.presets?.[0]?.id || null);
  const [outputs, setOutputs] = useState(saved.outputs || {});
  const [size, setSize] = useState(saved.size || { w: 800, h: 800 });
  const [planSeq, setPlanSeq] = useState(0);
  const [layoutVersion, setLayoutVersion] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  // AI requests: { id, task, label, meta, started, ended?, status: running|done|failed|cancelled, controller }
  const [jobs, setJobs] = useState([]);
  // Undo for applied alternatives: snapshots of a preset (and its node positions) taken just before each apply.
  const [undoStack, setUndoStack] = useState([]);
  // Conflict check: { presetId, summary, issues, basis } for the preset it was run on;
  // flash = nodes (and maybe the prompt) to mark for a few seconds: { ids: Map(id -> [issue]), prompt: bool, key }
  const [check, setCheck] = useState(null);
  const [flash, setFlash] = useState(null);
  const flashTimer = useRef(null);
  const [tab, setTab] = useState('node');
  const [error, setError] = useState(null);
  // Node positions per preset: { [presetId]: { [materialId]: {x, y} } }
  const positions = useRef(saved.positions || {});
  // Lens session (see src/lens.js) and what the graph highlights for it.
  const [lens, setLens] = useState(saved.lens || null);
  const [lensOpen, setLensOpen] = useState(false);
  const [lensHover, setLensHover] = useState(null); // node ids of the hovered card
  const [lensHoverCard, setLensHoverCard] = useState(null); // index of the hovered card (its proposed nodes show as ghosts)
  const [lensTool, setLensTool] = useState([]); // node ids of the active lens tool
  const [lensFocus, setLensFocus] = useState([]); // node ids the lens program points at right now
  const [appliedFlash, setAppliedFlash] = useState(null); // node ids changed by the last lens apply

  const preset = plan.presets.find((p) => p.id === activeId) || plan.presets[0] || null;
  const pid = preset?.id;
  const resolved = useMemo(() => resolvePreset(plan, preset), [plan, preset]);
  // Per material in this preset: how many alternatives can replace it, and whether this preset overrides it.
  const badges = useMemo(() => {
    const m = {};
    for (const x of [...plan.palette.entities, ...plan.palette.behaviors])
      m[x.id] = {
        alts: plan.palette.alternatives.filter((a) => a.replaces.includes(x.id)).length,
        overridden: Object.keys(presetEntry(preset, x.id)?.override || {}).length > 0,
      };
    return m;
  }, [plan, preset]);
  const presetPositions = useMemo(() => {
    if (!pid) return { current: {} };
    positions.current[pid] ||= {};
    return { current: positions.current[pid] };
  }, [pid, planSeq]);

  // The whole app state, as kept in localStorage and attached to every AI log (so a log can restore it).
  const snapshot = () => ({ prompt, plan, activeId: pid, outputs, size, positions: positions.current, lens });
  const persist = useCallback(() => {
    localStorage.setItem(STORE_KEY, JSON.stringify({ prompt, plan, activeId: pid, outputs, size, positions: positions.current, lens }));
  }, [prompt, plan, pid, outputs, size, lens]);
  useEffect(persist, [persist]);
  useEffect(() => {
    window.addEventListener('beforeunload', persist);
    return () => window.removeEventListener('beforeunload', persist);
  }, [persist]);

  const fail = (e) => setError(e.message || String(e));

  const running = jobs.filter((j) => j.status === 'running');
  const planJob = running.find((j) => j.task === 'plan');
  const genJobs = running.filter((j) => j.task === 'generate');
  const repairJob = running.find((j) => j.task === 'repair' && j.meta.presetId === pid);
  const busyKey = running.filter((j) => j.task === 'thumbnail').map((j) => j.meta.id).join('|');
  const busyIds = useMemo(() => new Set(busyKey ? busyKey.split('|') : []), [busyKey]);

  // Runs one AI request as a job. Resolves with the result, or null when cancelled.
  const runJob = async (task, label, vars, meta = {}) => {
    const id = Math.random().toString(36).slice(2);
    const controller = new AbortController();
    setJobs((js) => [...js, { id, task, label, meta, started: Date.now(), status: 'running', controller }]);
    const finish = (status) => {
      setJobs((js) => js.map((j) => (j.id === id ? { ...j, status, ended: Date.now() } : j)));
      setTimeout(() => setJobs((js) => js.filter((j) => j.id !== id)), 8000);
    };
    try {
      const result = await callTask(task, { ...vars, _state: snapshot(), _meta: { label, ...meta } }, controller.signal);
      finish('done');
      return result;
    } catch (e) {
      if (e.name === 'AbortError') {
        finish('cancelled');
        return null;
      }
      finish('failed');
      throw e;
    }
  };
  const cancelJob = (id) => jobs.find((j) => j.id === id)?.controller.abort();

  // ---- updates ----
  const updatePreset = useCallback(
    (fn) => setPlan((pl) => ({ ...pl, presets: pl.presets.map((p) => (p.id === pid ? fn(p, pl) : p)) })),
    [pid]
  );
  const changeMaterial = useCallback((id, patch) => {
    setPlan((pl) => ({
      ...pl,
      palette: {
        ...pl.palette,
        entities: pl.palette.entities.map((e) => (e.id === id ? { ...e, ...patch } : e)),
        behaviors: pl.palette.behaviors.map((b) => (b.id === id ? { ...b, ...patch } : b)),
      },
    }));
  }, []);
  // Content change for this preset only. A field set to undefined goes back to the palette default.
  const overrideMaterial = useCallback(
    (id, patch) =>
      updatePreset((p) => {
        const fix = (type) => (x) => (x.id === id ? { ...x, override: cleanOverride(type, { ...x.override, ...patch }) } : x);
        return { ...p, entities: p.entities.map(fix('entity')), behaviors: p.behaviors.map(fix('behavior')) };
      }),
    [updatePreset]
  );
  const changeAlternative = (id, patch) =>
    setPlan((pl) => ({ ...pl, palette: { ...pl.palette, alternatives: pl.palette.alternatives.map((a) => (a.id === id ? { ...a, ...patch } : a)) } }));

  // ---- AI actions ----
  const runPlan = async () => {
    if (!prompt.trim()) return;
    setError(null);
    try {
      const result = await runJob('plan', 'Design structure', { prompt, preset_count: String(PRESET_COUNT) });
      if (!result) return;
      const next = normalizePlan(result);
      positions.current = {};
      setPlan(next);
      setActiveId(next.presets[0].id);
      setOutputs({});
      setUndoStack([]);
      setSelectedId(null);
      setPlanSeq((s) => s + 1);
      setTab('node');
    } catch (e) {
      fail(e);
    }
  };

  // scope 'palette' redraws the default thumbnail; 'preset' redraws this preset's version (with its overrides).
  const redraw = (id, scope = 'palette') => {
    if (busyIds.has(id)) return;
    drawThumbnail(plan, pid, id, scope);
  };

  // Draws one node's thumbnail from the given design (not necessarily the rendered one: lens apply passes its result).
  const drawThumbnail = async (fromPlan, presetId, id, scope) => {
    const found = findMaterial(fromPlan, id);
    if (!found) return;
    const forPreset = fromPlan.presets.find((p) => p.id === presetId);
    const res = resolvePreset(fromPlan, forPreset);
    const node = scope === 'preset' ? [...res.entities, ...res.behaviors].find((x) => x.id === id) || found.item : found.item;
    setError(null);
    try {
      const result = await runJob(
        'thumbnail',
        `Thumbnail: ${node.name || id}${scope === 'preset' ? ` (${forPreset?.name})` : ''}`,
        { prompt, structure: designForLLM(fromPlan), node: stripNode(node), node_type: found.type },
        { id, scope, presetId }
      );
      if (!result) return;
      const code = result.thumbnail_code;
      if (scope === 'preset')
        setPlan((pl) => ({
          ...pl,
          presets: pl.presets.map((p) => {
            if (p.id !== presetId) return p;
            const fix = (type) => (x) => (x.id === id ? { ...x, override: cleanOverride(type, { ...x.override, thumbnail_code: code }) } : x);
            return { ...p, entities: p.entities.map(fix('entity')), behaviors: p.behaviors.map(fix('behavior')) };
          }),
        }));
      else changeMaterial(id, { thumbnail_code: code });
    } catch (e) {
      fail(e);
    }
  };

  const generate = async () => {
    if (!preset) return;
    const forId = pid;
    if (genJobs.some((j) => j.meta.presetId === forId)) return;
    setError(null);
    try {
      const result = await runJob(
        'generate',
        `Generate: ${preset.name}`,
        { prompt, structure: structureForLLM(resolved), width: String(size.w), height: String(size.h) },
        { presetId: forId }
      );
      if (result) setOutputs((o) => ({ ...o, [forId]: result }));
    } catch (e) {
      fail(e);
    }
  };

  const FLASH_MS = 9000;
  const flashIssues = (issues) => {
    const ids = new Map();
    for (const it of issues) for (const id of it.node_ids) ids.set(id, [...(ids.get(id) || []), it]);
    clearTimeout(flashTimer.current);
    setFlash({ ids, prompt: issues.some((it) => it.involves_prompt), key: Date.now() });
    flashTimer.current = setTimeout(() => setFlash(null), FLASH_MS);
  };

  const runCheck = async () => {
    if (!preset) return;
    const forId = pid;
    const structure = structureForLLM(resolved);
    setError(null);
    try {
      const result = await runJob('check', `Check conflicts: ${preset.name}`, { prompt, structure }, { presetId: forId });
      if (!result) return;
      const known = new Set([...resolved.entities, ...resolved.behaviors].map((x) => x.id));
      const issues = result.issues.map((it) => ({ ...it, node_ids: it.node_ids.filter((id) => known.has(id)) }));
      setCheck({ presetId: forId, summary: result.summary, issues, basis: JSON.stringify([prompt, structure]) });
      if (forId === pid) flashIssues(issues);
    } catch (e) {
      fail(e);
    }
  };

  const repair = async (errorText) => {
    const forId = pid;
    setError(null);
    try {
      const result = await runJob(
        'repair',
        `Fix error: ${preset.name}`,
        { prompt, structure: structureForLLM(resolved), code: outputs[forId].code, error: errorText },
        { presetId: forId }
      );
      if (result) setOutputs((o) => ({ ...o, [forId]: result }));
    } catch (e) {
      fail(e);
    }
  };

  // ---- lens ----
  const lensSession = lens && lens.presetId === pid ? lens : null;
  const lensBase = () => ({ prompt, structure: structureForLLM(resolved) });

  // annotation: the artist's marks on the artwork (src/annotate.js) or null; its images go to the model with the text.
  const inspectLens = async (concern, annotation = null) => {
    const output = outputs[pid];
    if (!output) return;
    const forId = pid;
    const known = new Set([...resolved.entities, ...resolved.behaviors].map((x) => x.id));
    setError(null);
    try {
      const result = await runJob(
        'lens_ideas',
        `Lens: inspect “${concern.slice(0, 40)}”`,
        { ...lensBase(), code: output.code, concern, annotation: annotation?.notes || 'none', _images: annotation?.images || [], custom: 'none' },
        { presetId: forId, annotation: annotation ? { size: annotation.size, marks: annotation.marks, notes: annotation.notes } : null }
      );
      if (!result) return;
      setLens(newLensSession(forId, concern, normalizeCards(result, known), annotation));
      setLensHover(null);
      setLensHoverCard(null);
    } catch (e) {
      fail(e);
    }
  };

  // The artist's own card, described in words: one card designed from it, added after the others and built.
  const addCustomCard = async (idea) => {
    const session = lensSession;
    const output = outputs[pid];
    if (!session || !output || !idea) return;
    const known = new Set([...resolved.entities, ...resolved.behaviors].map((x) => x.id));
    setError(null);
    try {
      const result = await runJob(
        'lens_ideas',
        `Lens: own card “${idea.slice(0, 30)}”`,
        {
          ...lensBase(),
          code: output.code,
          concern: session.concern,
          annotation: session.annotation?.notes || 'none',
          _images: session.annotation?.images || [],
          custom: `${idea}\n\nCards already shown (make this one different from them): ${session.cards.map((c) => c.title).join('; ') || 'none'}`,
        },
        { presetId: pid, custom: idea, concern: session.concern }
      );
      const card = result && normalizeCards(result, known).cards[0];
      if (!card) return;
      const same = (l) => l && l.presetId === session.presetId && l.concern === session.concern;
      const index = session.cards.length;
      setLens((l) => (same(l) ? { ...l, cards: [...l.cards, card] } : l));
      buildLens(index, { ...session, cards: [...session.cards, card] });
    } catch (e) {
      fail(e);
    }
  };

  const buildLens = async (index, session = lensSession) => {
    const card = session?.cards[index];
    if (!card || !outputs[pid]) return;
    setLens((l) => (l === session ? { ...l, active: index } : l));
    setError(null);
    try {
      const result = await runJob(
        'lens_build',
        `Lens: build “${card.title}”`,
        {
          ...lensBase(),
          code: outputs[pid].code,
          concern: session.concern,
          annotation: session.annotation?.notes || 'none',
          _images: session.annotation?.images || [],
          analysis: session.analysis,
          card: cardForLLM(card),
          other_cards: session.cards.filter((_, i) => i !== index).map((c) => c.title),
        },
        { presetId: pid, index }
      );
      if (!result) return;
      setLens((l) => (l && l.presetId === session.presetId && l.concern === session.concern ? { ...l, built: { ...l.built, [index]: result }, active: index } : l));
    } catch (e) {
      fail(e);
    }
  };

  // Fixes the program shown: the card's lens, or the current zoom level's.
  const repairLens = async (errorText) => {
    const index = lensSession?.active;
    const built = lensSession?.built[index];
    const program = shownProgram(built);
    if (!program || program.base) return;
    const level = built.zoom ? built.zoom.current : null;
    try {
      const result = await runJob('lens_repair', `Lens: fix error`, { structure: structureForLLM(resolved), code: program.code, error: errorText }, { presetId: pid, index, level });
      if (!result) return;
      setLens((l) =>
        updateBuilt(l, index, (b) => {
          if (level == null) return b === built ? { ...b, code: result.code } : b;
          if (b.zoom?.built[level] !== program) return b;
          return { ...b, zoom: { ...b.zoom, built: { ...b.zoom.built, [level]: { ...program, code: result.code } } } };
        })
      );
    } catch (e) {
      fail(e);
    }
  };

  // Replaces the program shown (the card's lens, or zoom level `level`) with fn(program), if test(program) still holds.
  const updateShown = (l, index, level, test, fn) =>
    updateBuilt(l, index, (b) => {
      if (level == null) return !b.zoom && test(b) ? fn(b) : b;
      const p = b.zoom?.built[level];
      return p && test(p) ? { ...b, zoom: { ...b.zoom, built: { ...b.zoom.built, [level]: fn(p) } } } : b;
    });
  const shownLevel = (built) => (built?.zoom ? built.zoom.current : null);

  // Changing the tools in words, in two steps: lens_edit_options lays out options (thumbnail, name, short summary) on the
  // program shown, as program.editOptions; picking one builds it (lens_edit). The previous program is kept for one undo.
  // tools: the tool list the program reported (setTools); selected: the active tool id; state: capture() JSON text or null.
  const editLens = async (request, tools, selected, state) => {
    const session = lensSession;
    const index = session?.active;
    const built = session?.built[index];
    const program = shownProgram(built);
    if (!program || program.base || !request) return;
    const level = shownLevel(built);
    const sel = tools.find((t) => t.id === selected);
    const vars = {
      ...lensBase(),
      concern: session.concern,
      card: shownCardForLLM(session.cards[index], built),
      code: program.code,
      tools: tools.map(({ id, name, hint }) => ({ id, name, hint })),
      selected_tool: sel ? `${sel.name} (id: ${sel.id})` : 'none',
      state: state ?? noState,
      request,
    };
    setError(null);
    try {
      const result = await runJob('lens_edit_options', `Lens: edit options “${request.slice(0, 30)}”`, vars, { presetId: pid, index, level, request });
      if (!result) return;
      const editOptions = newEditOptions(result, vars);
      setLens((l) => updateShown(l, index, level, (p) => p.code === program.code, (p) => ({ ...p, editOptions })));
    } catch (e) {
      fail(e);
    }
  };

  const pickEditOption = async (i) => {
    const session = lensSession;
    const index = session?.active;
    const built = session?.built[index];
    const program = shownProgram(built);
    const eo = program?.editOptions;
    if (!eo?.options[i]) return;
    if (running.some((j) => j.task === 'lens_edit' && j.meta.optionsId === eo.id)) return;
    const level = shownLevel(built);
    const sameOptions = (p) => p.editOptions?.id === eo.id;
    setLens((l) => updateShown(l, index, level, sameOptions, (p) => ({ ...p, editOptions: { ...p.editOptions, picked: i } })));
    setError(null);
    try {
      const { name, summary, change } = eo.options[i];
      const result = await runJob(
        'lens_edit',
        `Lens: edit “${name.slice(0, 30)}”`,
        { ...eo.vars, option: { name, summary, change } },
        { presetId: pid, index, level, request: eo.vars.request, optionsId: eo.id, option: i }
      );
      if (!result) return;
      setLens((l) =>
        updateShown(l, index, level, sameOptions, (p) => {
          const { prev: _p, editOptions: _e, ...before } = p;
          return { ...result, startState: eo.vars.state === noState ? null : eo.vars.state, prev: before };
        })
      );
    } catch (e) {
      fail(e);
    }
  };

  const dismissEditOptions = () => {
    const index = lensSession?.active;
    const built = lensSession?.built[index];
    setLens((l) => updateShown(l, index, shownLevel(built), (p) => !!p.editOptions, ({ editOptions: _e, ...p }) => p));
  };

  const undoLensEdit = () => {
    const index = lensSession?.active;
    const built = lensSession?.built[index];
    const program = shownProgram(built);
    if (!program?.prev) return;
    setLens((l) => updateShown(l, index, shownLevel(built), (p) => p === program, (p) => p.prev));
  };

  // ---- semantic zoom ----
  // state: what the artist had set in the program shown (capture() JSON text), or null.
  const noState = "null (the lens could not report its state; use the program's current values)";
  const knownIds = () => new Set([...resolved.entities, ...resolved.behaviors].map((x) => x.id));

  // picked: query is an aspect the artist chose from the ones a vague zoom offered. Lays out the coarsest level only.
  const zoomLens = async (query, state, picked = false) => {
    const session = lensSession;
    const index = session?.active;
    const built = session?.built[index];
    const program = shownProgram(built);
    if (!program) return;
    const known = cardIds(session.cards[index], knownIds());
    const from = shownCardForLLM(session.cards[index], built);
    const zoomId = Math.random().toString(36).slice(2);
    setError(null);
    try {
      const result = await runJob(
        'lens_zoom',
        `Lens: zoom${query ? ` “${query.slice(0, 30)}”` : ''}`,
        {
          ...lensBase(),
          concern: session.concern,
          card: from,
          code: program.code,
          state: state ?? noState,
          query: picked ? `${query} (the artist picked this aspect)` : query || "none (zoom on the current lens's concern)",
          axis: 'not chosen yet',
          path: 'none (the zoom starts: lay out the coarsest level)',
          custom: 'none',
        },
        { presetId: pid, index, query, picked, zoomId, base_state: state ?? null }
      );
      if (!result) return;
      setLens((l) =>
        l && l.presetId === session.presetId && l.concern === session.concern
          ? updateBuilt(l, index, (b) => ({ ...stashZoom(b), zoom: newZoom(result, { id: zoomId, query, base: { code: program.code, state: state ?? null }, from, knownIds: known }) }))
          : l
      );
    } catch (e) {
      fail(e);
    }
  };

  const zoomPathForLLM = (zoom, key) => zoomKeys(key).map((k, i) => ({ level: i + 1, name: zoomOption(zoom, k)?.name, summary: zoomOption(zoom, k)?.summary }));

  // Lays out the level under a picked option: finer alternatives within it.
  const layOutZoomLevel = async (index, zoom, key) => {
    const session = lensSession;
    try {
      const result = await runJob(
        'lens_zoom',
        `Lens: zoom finer under “${zoomOption(zoom, key).name.slice(0, 30)}”`,
        {
          ...lensBase(),
          concern: session.concern,
          card: zoom.from ?? cardForLLM(session.cards[index]),
          code: zoom.base.code,
          state: zoom.base.state ?? noState,
          query: zoom.query || "none (zoom on the current lens's concern)",
          axis: zoom.axis,
          path: zoomPathForLLM(zoom, key),
          custom: 'none',
        },
        { presetId: pid, index, zoomId: zoom.id, parent: key }
      );
      if (!result) return;
      const level = zoomLevel(result, cardIds(session.cards[index], knownIds()));
      setLens((l) => updateBuilt(l, index, (b) => updateZoom(b, zoom.id, (z) => ({ ...z, options: { ...z.options, [key]: level } }))));
    } catch (e) {
      fail(e);
    }
  };

  const buildZoomLevel = async (index, zoom, key, state) => {
    const session = lensSession;
    const base = zoomBaseFor(zoom, key);
    const option = zoomOption(zoom, key);
    setError(null);
    try {
      const result = await runJob(
        'lens_zoom_level',
        `Lens: zoom option “${option.name}”`,
        {
          ...lensBase(),
          concern: session.concern,
          card: cardForLLM(session.cards[index]),
          code: base.code,
          state: state ?? base.state ?? noState,
          axis: zoom.axis,
          path: zoomParent(key) ? zoomPathForLLM(zoom, zoomParent(key)) : 'none (this option is at the coarsest level)',
          siblings: zoom.options[zoomParent(key)].list.filter((o) => o !== option).map((o) => ({ name: o.name, summary: o.summary })),
          level: { level: zoomKeys(key).length, ...option },
        },
        { presetId: pid, index, zoomId: zoom.id, level: key, base: base.key, state: state ?? null }
      );
      if (!result) return;
      // startState: what the artist had set in the base program, restored when this program first runs (before it has its own).
      const built = { ...result, startState: state ?? base.state ?? null };
      setLens((l) => updateBuilt(l, index, (b) => updateZoom(b, zoom.id, (z) => ({ ...z, built: { ...z.built, [key]: built } }))));
    } catch (e) {
      fail(e);
    }
  };

  // The artist's own option at a level, described in words: one option designed from it, added to that level and picked.
  const addCustomZoomOption = async (parent, idea, state) => {
    const session = lensSession;
    const index = session?.active;
    const zoom = session?.built[index]?.zoom;
    const level = zoom?.options[parent];
    if (!level || !idea) return;
    setError(null);
    try {
      const result = await runJob(
        'lens_zoom',
        `Lens: own zoom choice “${idea.slice(0, 30)}”`,
        {
          ...lensBase(),
          concern: session.concern,
          card: zoom.from ?? cardForLLM(session.cards[index]),
          code: zoom.base.code,
          state: zoom.base.state ?? noState,
          query: zoom.query || "none (zoom on the current lens's concern)",
          axis: zoom.axis,
          path: parent ? zoomPathForLLM(zoom, parent) : 'none (the option is at the coarsest level)',
          custom: `${idea}\n\nOptions already at this level: ${level.list.map((o) => o.name).join('; ') || 'none'}`,
        },
        { presetId: pid, index, zoomId: zoom.id, customAt: parent, custom: idea }
      );
      const option = result && zoomLevel(result, cardIds(session.cards[index], knownIds())).list[0];
      if (!option) return;
      const key = parent ? `${parent}.${level.list.length}` : String(level.list.length);
      const add = (z) => ({ ...z, current: key, options: { ...z.options, [parent]: { ...z.options[parent], list: [...z.options[parent].list, option] } } });
      setLens((l) => updateBuilt(l, index, (b) => updateZoom(b, zoom.id, add)));
      const next = add(zoom);
      buildZoomLevel(index, next, key, state);
      layOutZoomLevel(index, next, key);
    } catch (e) {
      fail(e);
    }
  };

  // Picks an option: shows it (generated if needed, from what the artist has set in the program it builds on) and lays out
  // the finer level under it, if that is not laid out yet. retry: build the current option again after its build failed or was cancelled.
  const pickZoomLevel = (key, state, retry = false) => {
    const index = lensSession?.active;
    const zoom = lensSession?.built[index]?.zoom;
    if (!zoom || !zoomOption(zoom, key) || (key === zoom.current && !retry)) return;
    if (key !== zoom.current) setLens((l) => updateBuilt(l, index, (b) => (b.zoom?.id === zoom.id ? { ...b, zoom: { ...b.zoom, current: key } } : b)));
    const building = running.some((j) => j.task === 'lens_zoom_level' && j.meta.zoomId === zoom.id && j.meta.level === key);
    if (!zoom.built[key] && !building) buildZoomLevel(index, zoom, key, state);
    const layingOut = running.some((j) => j.task === 'lens_zoom' && j.meta.zoomId === zoom.id && j.meta.parent === key);
    if (!zoom.options[key] && !layingOut) layOutZoomLevel(index, zoom, key);
  };

  // Leaving keeps the zoom in the card's history; it can be revisited as it was, or forgotten.
  const exitZoom = () => setLens((l) => updateBuilt(l, lensSession?.active, stashZoom));
  const revisitLensZoom = (id) => setLens((l) => updateBuilt(l, lensSession?.active, (b) => revisitZoom(b, id)));
  const forgetLensZoom = (id) => setLens((l) => updateBuilt(l, lensSession?.active, (b) => forgetZoom(b, id)));

  const applyLens = async (scope, captured) => {
    const index = lensSession?.active;
    const card = lensSession?.cards[index];
    const built = lensSession?.built[index];
    const program = shownProgram(built);
    if (!program) return;
    const forId = pid;
    setError(null);
    try {
      const result = await runJob(
        'lens_apply',
        `Lens: apply “${card.title}”`,
        { ...lensBase(), card: shownCardForLLM(card, built), state: captured.state ?? noState, code: program.code },
        { presetId: forId, index, scope, level: built.zoom?.current ?? null }
      );
      if (!result) return;
      const before = structuredClone(snapshot());
      const { plan: next, changed, idMap, forkOf } = applyLensResult(plan, forId, result, scope, savedLensOf(lensSession, index, captured.state));
      // A fork takes the place of its original on the canvas.
      const pos = (positions.current[forId] ||= {});
      for (const [id, fid] of Object.entries(forkOf)) if (pos[id]) pos[fid] = { ...pos[id] };
      setPlan(next);
      const code = renameNodeMarks(result.code, { ...idMap, ...forkOf });
      setOutputs((o) => ({ ...o, [forId]: { code, notes: [result.explanation, result.notes].filter(Boolean).join('\n\n') } }));
      setLens(null);
      setLensOpen(false);
      setLensHover(null);
      setLensHoverCard(null);
      setBeforeRestore({ state: before, file: null, label: `Lens applied: ${card.title}`, notes: [result.explanation] });
      setPlanSeq((n) => n + 1);
      setAppliedFlash(changed);
      setTimeout(() => setAppliedFlash(null), 9000);
      // Content changed, so the thumbnails of those nodes are redrawn (new ones have none yet).
      const added = new Set(changed.filter((id) => !findMaterial(plan, id)));
      for (const id of changed) drawThumbnail(next, forId, id, added.has(id) || scope === 'palette' ? 'palette' : 'preset');
    } catch (e) {
      fail(e);
    }
  };

  const activeLensNodes = (session) => {
    const z = session.built[session.active]?.zoom;
    return (z && zoomOption(z, z.current)?.node_ids) || session.cards[session.active]?.node_ids;
  };
  const lensHighlight = useMemo(() => {
    if (appliedFlash?.length) return new Set(appliedFlash);
    if (!lensOpen) return null;
    const ids = lensHover?.length ? lensHover : lensFocus.length ? lensFocus : lensTool.length ? lensTool : lensSession?.active != null ? activeLensNodes(lensSession) : null;
    // A fork's saved lens may still name the nodes it was made on; they point at the forks now.
    const map = lensSession?.id_map || {};
    return ids?.length ? new Set(ids.map((id) => map[id] || id)) : null;
  }, [appliedFlash, lensOpen, lensHover, lensFocus, lensTool, lensSession]);

  // A node's name, also for the nodes lens cards propose (not in the structure yet).
  const nodeName = (id) => findMaterial(plan, id)?.item.name || lensSession?.cards.flatMap((c) => c.new_nodes || []).find((n) => n.id === id)?.name || id;

  // Nodes a card would add, drawn faintly in the graph: the hovered card's, else the open card's. Nothing is added
  // until the lens is applied.
  const lensGhost = useMemo(() => {
    if (!lensOpen || !lensSession || appliedFlash?.length) return null;
    const card = lensSession.cards[lensHoverCard ?? (lensHover?.length ? -1 : lensSession.active ?? -1)];
    const nodes = (card?.new_nodes || []).filter((n) => !presetHas(preset, n.id));
    return nodes.length ? { nodes, links: card.new_links || [] } : null;
  }, [lensOpen, lensSession, lensHoverCard, lensHover, appliedFlash, plan, preset]);

  // Opens the lens a fork was made with, its tools ready to use again.
  const openSavedLens = (id, index = 0) => {
    const lens = lensesOf(findMaterial(plan, id)?.item)[index];
    if (!lens || !outputs[pid]) return;
    setLens(sessionFromSaved(pid, lens));
    setLensHover(null);
    setLensHoverCard(null);
    setLensOpen(true);
  };
  const deleteSavedLens = (id, index) => {
    const item = findMaterial(plan, id)?.item;
    if (item) changeMaterial(id, withoutLens(item, index));
  };

  // ---- history (ai-logs) ----
  const [historyOpen, setHistoryOpen] = useState(false);
  // The state just before the last restore, so a restore can be taken back.
  const [beforeRestore, setBeforeRestore] = useState(null);

  const loadAppState = (st, restoredCheck = null) => {
    for (const j of jobs) if (j.status === 'running') j.controller.abort();
    positions.current = structuredClone(st.positions || {});
    setPrompt(st.prompt || '');
    setLens(st.lens || null);
    setLensOpen(!!st.lensOpen);
    setLensHover(null);
    setLensHoverCard(null);
    setAppliedFlash(null);
    setPlan(st.plan || emptyPlan());
    setActiveId(st.activeId || st.plan?.presets?.[0]?.id || null);
    setOutputs(st.outputs || {});
    if (st.size) setSize(st.size);
    setUndoStack([]);
    setSelectedId(null);
    clearTimeout(flashTimer.current);
    setFlash(null);
    setCheck(restoredCheck);
    setError(null);
    setPlanSeq((n) => n + 1);
    setTab('node');
  };

  const restoreFromHistory = (result, file) => {
    setBeforeRestore({ state: structuredClone(snapshot()), file, notes: result.notes || [] });
    loadAppState({ ...result.state, lensOpen: result.openLens }, result.check || null);
    setHistoryOpen(false);
  };

  const undoRestore = () => {
    if (!beforeRestore) return;
    loadAppState(beforeRestore.state);
    setBeforeRestore(null);
  };

  // ---- preset edits ----
  const nextFreePosition = () => {
    const ps = Object.values(presetPositions.current);
    if (!ps.length) return { x: 0, y: 0 };
    return { x: Math.max(...ps.map((p) => p.x)) + 330, y: Math.min(...ps.map((p) => p.y)) };
  };

  const addMaterialToPreset = useCallback(
    (id, position) => {
      presetPositions.current[id] = position || nextFreePosition();
      updatePreset((p, pl) => addToPreset(pl, p, id));
    },
    [updatePreset, presetPositions]
  );

  const connect = useCallback(
    ({ source, target }) => {
      updatePreset((p, pl) => {
        if (pl.palette.behaviors.some((b) => b.id === source)) return addLink(p, 't', source, target);
        return addLink(p, 'm', source, target);
      });
      // Becoming a collection is a property of the material.
      setPlan((pl) =>
        pl.palette.entities.some((e) => e.id === source)
          ? { ...pl, palette: { ...pl.palette, entities: pl.palette.entities.map((e) => (e.id === target ? { ...e, kind: 'collection' } : e)) } }
          : pl
      );
    },
    [updatePreset]
  );

  const deleteLinks = useCallback(
    (edgeIds) =>
      updatePreset((p) =>
        edgeIds.reduce((acc, id) => {
          const [kind, from, to] = id.split('|');
          return removeLink(acc, kind, from, to);
        }, p)
      ),
    [updatePreset]
  );

  const removeNodes = useCallback((ids) => updatePreset((p) => removeFromPreset(p, ids)), [updatePreset]);

  const changeLinks = (id, patch) =>
    updatePreset((p) => ({
      ...p,
      entities: patch.members ? p.entities.map((e) => (e.id === id ? { ...e, members: patch.members } : e)) : p.entities,
      behaviors: patch.targets ? p.behaviors.map((b) => (b.id === id ? { ...b, targets: patch.targets } : b)) : p.behaviors,
    }));

  const applyAlt = (altId) => {
    const alt = plan.palette.alternatives.find((a) => a.id === altId);
    if (!alt || !preset) return;
    const { removed, incoming } = applyAlternative(plan, preset, alt);
    // Incoming materials take the places of the ones leaving; the rest go next to the graph.
    const pos = presetPositions.current;
    let free = nextFreePosition();
    incoming.forEach((id, i) => {
      if (removed[i] && pos[removed[i]]) pos[id] = pos[removed[i]];
      else {
        pos[id] = free;
        free = { x: free.x, y: free.y + 250 };
      }
    });
    setUndoStack((st) => [
      ...st.slice(-29),
      { presetId: pid, preset: structuredClone(preset), positions: { ...pos }, label: altLabel(alt) },
    ]);
    updatePreset((p, pl) => applyAlternative(pl, p, alt).preset);
  };

  const altLabel = (alt) => {
    const nm = (id) => findMaterial(plan, id)?.item.name || id;
    return `${alt.replaces.map(nm).join(' + ') || 'add'} → ${alt.with.map(nm).join(' + ') || 'nothing'}`;
  };

  // Undo the latest apply in the current preset.
  const presetUndo = undoStack.filter((u) => u.presetId === pid);
  const lastUndo = presetUndo[presetUndo.length - 1];
  const undoApply = useCallback(() => {
    if (!lastUndo) return;
    positions.current[pid] = { ...lastUndo.positions };
    setPlan((pl) => ({ ...pl, presets: pl.presets.map((p) => (p.id === lastUndo.presetId ? lastUndo.preset : p)) }));
    setUndoStack((st) => st.filter((u) => u !== lastUndo));
    setPlanSeq((s) => s + 1); // remount the graph so restored positions are used
  }, [lastUndo, pid]);

  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable) return;
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && lastUndo) {
        e.preventDefault();
        undoApply();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undoApply, lastUndo]);

  const setKind = (id, kind, scope) => {
    const clearMembers = (p) => ({ ...p, entities: p.entities.map((e) => (e.id === id ? { ...e, members: [] } : e)) });
    if (scope === 'preset') {
      overrideMaterial(id, { kind });
      if (kind === 'primitive') updatePreset(clearMembers);
      return;
    }
    changeMaterial(id, { kind });
    if (kind === 'primitive') setPlan((pl) => ({ ...pl, presets: pl.presets.map((p) => (presetEntry(p, id)?.override?.kind ? p : clearMembers(p))) }));
  };

  const deleteMaterial = (id) => {
    setPlan((pl) => ({
      ...pl,
      palette: {
        entities: pl.palette.entities.filter((e) => e.id !== id),
        behaviors: pl.palette.behaviors.filter((b) => b.id !== id),
        alternatives: pl.palette.alternatives
          .map((a) => ({
            ...a,
            replaces: a.replaces.filter((x) => x !== id),
            with: a.with.filter((x) => x !== id),
            links: a.links.filter((l) => l.from !== id && l.to !== id),
          }))
          .filter((a) => a.replaces.length || a.with.length),
      },
      presets: pl.presets.map((p) => removeFromPreset(p, [id])),
    }));
    setSelectedId(null);
  };

  const newMaterial = (type) => {
    const id = newMaterialId(plan, type);
    const base = { id, name: '', description: '', thumbnail_code: '' };
    const item = type === 'entity' ? { ...base, kind: 'primitive', appearance: '' } : { ...base, tags: [], mechanism: '' };
    setPlan((pl) => ({
      ...pl,
      palette: type === 'entity' ? { ...pl.palette, entities: [...pl.palette.entities, item] } : { ...pl.palette, behaviors: [...pl.palette.behaviors, item] },
    }));
    if (pid) addMaterialToPreset(id);
    setSelectedId(id);
    setTab('node');
  };

  const newAlternative = () => {
    const id = newMaterialId(plan, 'alt');
    const from = selectedId && findMaterial(plan, selectedId) ? [selectedId] : [];
    setPlan((pl) => ({ ...pl, palette: { ...pl.palette, alternatives: [...pl.palette.alternatives, { id, description: '', replaces: from, with: [], links: [] }] } }));
    setSelectedId(id);
    setTab('node');
  };

  const deleteAlternative = (id) => {
    setPlan((pl) => ({ ...pl, palette: { ...pl.palette, alternatives: pl.palette.alternatives.filter((a) => a.id !== id) } }));
    setSelectedId(null);
  };

  const duplicatePreset = () => {
    if (!preset) return;
    const copy = { ...structuredClone(preset), ...blankPreset(plan.presets, `${preset.name} copy`), entities: structuredClone(preset.entities), behaviors: structuredClone(preset.behaviors), concept: preset.concept };
    positions.current[copy.id] = { ...positions.current[pid] };
    setPlan((pl) => ({ ...pl, presets: [...pl.presets, copy] }));
    setActiveId(copy.id);
  };

  const deletePreset = () => {
    if (plan.presets.length < 2) return;
    const rest = plan.presets.filter((p) => p.id !== pid);
    setPlan((pl) => ({ ...pl, presets: pl.presets.filter((p) => p.id !== pid) }));
    setActiveId(rest[0].id);
  };

  const genJob = genJobs.find((j) => j.meta.presetId === pid);
  const checkJob = running.find((j) => j.task === 'check' && j.meta.presetId === pid);
  const shownCheck = check && check.presetId === pid ? check : null;
  const checkStale = shownCheck && shownCheck.basis !== JSON.stringify([prompt, structureForLLM(resolved)]);
  const nodeWarnings = flash?.ids || null;
  const hasPlan = plan.palette.entities.length + plan.palette.behaviors.length > 0;
  const hasPreset = resolved.entities.length + resolved.behaviors.length > 0;

  return (
    <div className="app">
      <header>
        <div className="brand">dorin</div>
        <textarea
          key={flash?.prompt ? flash.key : 'prompt'}
          className={`prompt ${flash?.prompt ? 'warn-flash' : ''}`}
          title={flash?.prompt ? 'A conflict involves the prompt itself — see the issues list' : undefined}
          rows={2}
          placeholder="Describe the artwork…"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) runPlan();
          }}
        />
        <button className="primary" onClick={runPlan} disabled={!!planJob || !prompt.trim()}>
          {planJob ? (
            <>
              Designing… <Elapsed since={planJob.started} />
            </>
          ) : (
            'Design structure'
          )}
        </button>
        <button className="primary accent" onClick={generate} disabled={!hasPreset || !!genJob}>
          {genJob ? (
            <>
              Generating… <Elapsed since={genJob.started} />
            </>
          ) : (
            `Generate “${preset?.name || ''}”`
          )}
        </button>
        <button onClick={() => setHistoryOpen(true)} title="Restore an earlier state from the AI logs (ai-logs/)">
          History
        </button>
      </header>
      <JobsBar jobs={jobs} onCancel={cancelJob} />
      {beforeRestore && (
        <div className="restore-banner">
          <span>
            {beforeRestore.label || (
              <>
                Restored from <code>{beforeRestore.file}</code>
              </>
            )}
            {beforeRestore.notes.map((n, i) => (
              <em key={i}> {n}</em>
            ))}
          </span>
          <button onClick={undoRestore}>{beforeRestore.label ? '↶ Undo' : '↶ Back to the state before restoring'}</button>
          <button className="ghost" onClick={() => setBeforeRestore(null)}>
            Keep
          </button>
        </div>
      )}
      {historyOpen && <HistoryPanel onRestore={restoreFromHistory} onClose={() => setHistoryOpen(false)} />}
      {error && (
        <div className="error-banner">
          <pre>{error}</pre>
          <button onClick={() => setError(null)}>×</button>
        </div>
      )}
      <main className={lensOpen ? 'lens-mode' : ''}>
        {hasPlan && !lensOpen && (
          <PalettePanel
            plan={plan}
            preset={preset}
            selectedId={selectedId}
            busyIds={busyIds}
            onSelect={(id) => {
              setSelectedId(id);
              setTab('node');
            }}
            onAdd={(id) => addMaterialToPreset(id)}
            onNew={newMaterial}
            onApplyAlt={applyAlt}
            onNewAlt={newAlternative}
          />
        )}
        <section className="graph">
          {hasPlan && (
            <div className="graph-bar">
              <div className="preset-tabs">
                {plan.presets.map((p) => (
                  <button
                    key={p.id}
                    className={p.id === pid ? 'on' : ''}
                    onClick={() => {
                      setActiveId(p.id);
                      setSelectedId(null);
                    }}
                    title={p.concept}
                  >
                    {p.name}
                    {outputs[p.id] && <span className="dot" title="has output" />}
                  </button>
                ))}
                <button className="ghost" onClick={duplicatePreset} title="Duplicate this preset">
                  + copy
                </button>
              </div>
              <div className="row">
                <button onClick={runCheck} disabled={!hasPreset || !!checkJob} title="Look for contradictions in this preset's structure and the prompt">
                  {checkJob ? (
                    <>
                      Checking… <Elapsed since={checkJob.started} />
                    </>
                  ) : (
                    '⚠ Check conflicts'
                  )}
                </button>
                {lastUndo && (
                  <button onClick={undoApply} title={`Undo apply: ${lastUndo.label}  (⌘Z)`}>
                    ↶ Undo apply{presetUndo.length > 1 ? ` (${presetUndo.length})` : ''}
                  </button>
                )}
                <button
                  className={lensOpen ? 'on' : ''}
                  onClick={() => setLensOpen((v) => !v)}
                  disabled={!outputs[pid] && !lensOpen}
                  title={outputs[pid] ? 'Look into the logic behind something in the artwork and reshape it' : 'Generate the artwork first'}
                >
                  ◎ Lens
                </button>
                <button className="ghost" onClick={() => setLayoutVersion((v) => v + 1)}>
                  Tidy layout
                </button>
              </div>
            </div>
          )}
          {hasPlan && (preset?.concept || plan.title) && (
            <div className="plan-title">
              <strong>{plan.title}</strong>
              <span>{preset?.concept || plan.concept}</span>
            </div>
          )}
          {!hasPlan && !planJob && <div className="graph-empty">Enter a prompt to design entities and behaviors.</div>}
          {planJob && !hasPlan && (
            <div className="graph-empty">
              The model is designing the palette and presets… <Elapsed since={planJob.started} />
            </div>
          )}
          <div className="flow">
            <ReactFlowProvider key={`${planSeq}:${pid}`}>
              <GraphView
                graph={resolved}
                badges={badges}
                warnings={nodeWarnings}
                highlight={lensHighlight}
                ghost={lensGhost}
                fitKey={lensOpen}
                flashKey={flash?.key}
                busyIds={busyIds}
                layoutVersion={layoutVersion}
                positionsRef={presetPositions}
                onSelect={(id) => {
                  if (id) {
                    setSelectedId(id);
                    setTab('node');
                  }
                }}
                onConnectLink={connect}
                onDeleteLinks={deleteLinks}
                onDeleteNodes={removeNodes}
                onDropMaterial={addMaterialToPreset}
              />
            </ReactFlowProvider>
            {shownCheck && (
              <IssuesPanel
                key={shownCheck.basis}
                check={shownCheck}
                presetName={preset?.name}
                stale={checkStale}
                nameOf={nodeName}
                onFlash={(i) => flashIssues(i == null ? shownCheck.issues : [shownCheck.issues[i]])}
                onClose={() => {
                  setCheck(null);
                  setFlash(null);
                }}
              />
            )}
          </div>
        </section>
        {lensOpen ? (
          <LensPanel
            key={pid}
            presetName={preset?.name}
            output={outputs[pid] || null}
            session={lensSession}
            jobs={{
              ideas: running.find((j) => j.task === 'lens_ideas' && !j.meta.custom && j.meta.presetId === pid),
              customCard: running.find((j) => j.task === 'lens_ideas' && j.meta.custom && j.meta.presetId === pid),
              build: running.find((j) => j.task === 'lens_build' && j.meta.presetId === pid),
              repair: running.find((j) => j.task === 'lens_repair' && j.meta.presetId === pid),
              apply: running.find((j) => j.task === 'lens_apply' && j.meta.presetId === pid),
              zoom: running.find((j) => j.task === 'lens_zoom' && j.meta.parent == null && j.meta.customAt == null && j.meta.presetId === pid && j.meta.index === lensSession?.active),
              customOptions: running.filter((j) => j.task === 'lens_zoom' && j.meta.customAt != null && j.meta.presetId === pid && j.meta.index === lensSession?.active),
              zoomLevels: running.filter((j) => j.task === 'lens_zoom' && j.meta.parent != null && j.meta.presetId === pid && j.meta.index === lensSession?.active),
              editOptions: running.find((j) => j.task === 'lens_edit_options' && j.meta.presetId === pid && j.meta.index === lensSession?.active),
              edit: running.find((j) => j.task === 'lens_edit' && j.meta.presetId === pid && j.meta.index === lensSession?.active),
              levels: running.filter((j) => j.task === 'lens_zoom_level' && j.meta.presetId === pid && j.meta.index === lensSession?.active),
            }}
            nameOf={nodeName}
            onInspect={inspectLens}
            onBuild={(i) => buildLens(i)}
            onCustomCard={addCustomCard}
            onCustomZoomOption={addCustomZoomOption}
            onOpenCard={(i) => setLens((l) => ({ ...l, active: i }))}
            onCloseCard={() => {
              setLens((l) => ({ ...l, active: null }));
              setLensTool([]);
              setLensFocus([]);
            }}
            onApply={applyLens}
            onRepair={repairLens}
            onZoom={zoomLens}
            onZoomLevel={pickZoomLevel}
            onExitZoom={exitZoom}
            onRevisitZoom={revisitLensZoom}
            onForgetZoom={forgetLensZoom}
            onEdit={editLens}
            onEditPick={pickEditOption}
            onEditDismiss={dismissEditOptions}
            onUndoEdit={undoLensEdit}
            onClose={() => {
              setLensOpen(false);
              setLensHover(null);
              setLensHoverCard(null);
            }}
            onHover={(ids, card) => {
              setLensHover(ids);
              setLensHoverCard(card ?? null);
            }}
            onTool={setLensTool}
            onFocus={setLensFocus}
          />
        ) : (
        <aside className={tab === 'output' ? 'wide' : ''}>
          {hasPlan && tab !== 'output' && (
            <MiniPreview
              key={pid}
              presetName={preset?.name}
              output={outputs[pid] || null}
              generatingJob={genJob}
              canGenerate={hasPreset}
              onGenerate={generate}
              onOpen={() => setTab('output')}
              onLens={outputs[pid] ? () => setLensOpen(true) : null}
            />
          )}
          <nav className="tabs">
            <button className={tab === 'node' ? 'on' : ''} onClick={() => setTab('node')}>
              Structure
            </button>
            <button className={tab === 'output' ? 'on' : ''} onClick={() => setTab('output')}>
              Output
            </button>
          </nav>
          <div className="panel">
            {tab === 'node' ? (
              <Inspector
                plan={plan}
                preset={preset}
                resolved={resolved}
                selectedId={selectedId}
                busyIds={busyIds}
                onSelect={setSelectedId}
                onChangeMaterial={changeMaterial}
                onOverride={overrideMaterial}
                onChangeAlternative={changeAlternative}
                onApplyAlt={applyAlt}
                onDeleteAlternative={deleteAlternative}
                onNewAlt={newAlternative}
                onChangeLinks={changeLinks}
                onChangeMeta={(patch) => setPlan((p) => ({ ...p, ...patch }))}
                onChangePreset={(patch) => updatePreset((p) => ({ ...p, ...patch }))}
                onSetKind={setKind}
                onRedraw={redraw}
                onAddToPreset={(id) => addMaterialToPreset(id)}
                onRemoveFromPreset={(id) => removeNodes([id])}
                onDeleteMaterial={deleteMaterial}
                onOpenLens={outputs[pid] ? openSavedLens : null}
                onDeleteLens={deleteSavedLens}
                onDuplicatePreset={duplicatePreset}
                onDeletePreset={deletePreset}
              />
            ) : (
              <OutputPanel
                key={pid}
                presetName={preset?.name}
                output={outputs[pid] || null}
                size={size}
                onSize={setSize}
                canGenerate={hasPreset}
                generatingJob={genJob}
                onGenerate={generate}
                repairingJob={repairJob}
                onRepair={repair}
                onCodeEdit={(code) => setOutputs((o) => ({ ...o, [pid]: { ...o[pid], code } }))}
              />
            )}
          </div>
        </aside>
        )}
      </main>
    </div>
  );
}
