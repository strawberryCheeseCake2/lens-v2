// Rebuild the app state from ai-logs.
//
// Logs written by this version carry `app_state` (the whole app right before the call) and `app_meta`
// (what the call was for). Restoring = that snapshot + the call's result applied the way the app applies it.
//
// Older logs have no snapshot. They are replayed instead: the nearest earlier `plan` log gives the design,
// then every later successful thumbnail / generate / repair up to the chosen log is laid on top.
import { normalizePlan, structureForLLM, resolvePreset } from './structure.js';
import { applyLensResult, cardIds, renameNodeMarks, savedLensOf, newEditOptions, newLensSession, newZoom, normalizeCards, updateBuilt, updateZoom, zoomLevel, stashZoom } from './lens.js';

const ok = (e) => !e.error && e.output != null;

// Restorable without a snapshot: a successful plan log, or any log that carries the structure it was given
// (rebuilt by replay from an earlier plan log, or from that structure alone).
export function canRestore(summary) {
  if (summary.has_state) return true;
  if (summary.task === 'plan') return summary.ok;
  return summary.task !== '?';
}

function previousPlan(summary, list) {
  return list.find((s) => s.task === 'plan' && s.ok && s.timestamp && s.timestamp <= summary.timestamp);
}

// Returns { state, check?, notes[] }. `state` has the shape the app keeps in localStorage.
export async function stateFromLog(entry, list, readLog) {
  if (entry.app_state) return fromSnapshot(entry);
  return replay(entry, list, readLog);
}

function fromSnapshot(entry) {
  const state = structuredClone(entry.app_state);
  state.outputs ||= {};
  state.positions ||= {};
  const notes = [];
  let check = null;
  const meta = entry.app_meta || {};
  // Lens calls happen with the lens open; restoring one reopens it.
  const openLens = entry.task.startsWith('lens_') && entry.task !== 'lens_apply';
  if (!ok(entry)) {
    notes.push(`This call ${entry.cancelled ? 'was cancelled' : 'failed'}; restored the state from just before it.`);
    return { state, notes, openLens };
  }
  switch (entry.task) {
    case 'plan':
      return { state: planState(entry, state.size), notes };
    case 'thumbnail':
      applyThumbnail(state, meta, entry.output.thumbnail_code);
      break;
    case 'generate':
    case 'repair':
      if (meta.presetId) state.outputs[meta.presetId] = entry.output;
      break;
    case 'check':
      check = checkState(entry, meta.presetId);
      break;
    case 'lens_ideas': {
      const known = new Set([...(entry.input_vars.structure?.entities || []), ...(entry.input_vars.structure?.behaviors || [])].map((m) => m.id));
      // The marks are in the call's meta, their images in the log entry.
      const annotation = meta.annotation ? { ...meta.annotation, images: entry.input_images || [] } : null;
      // The artist's own card is added after the cards shown.
      if (meta.custom) {
        const card = normalizeCards(entry.output, known).cards[0];
        if (card && state.lens) state.lens = { ...state.lens, cards: [...state.lens.cards, card] };
        break;
      }
      state.lens = newLensSession(meta.presetId, entry.input_vars.concern, normalizeCards(entry.output, known), annotation);
      break;
    }
    case 'lens_build':
      if (state.lens) state.lens = { ...state.lens, built: { ...state.lens.built, [meta.index]: entry.output }, active: meta.index };
      break;
    case 'lens_repair': {
      const built = state.lens?.built?.[meta.index];
      if (!built) break;
      const code = entry.output.code;
      const level = meta.level ?? null;
      state.lens = updateBuilt(state.lens, meta.index, (b) =>
        level == null ? { ...b, code } : b.zoom?.built[level] ? { ...b, zoom: { ...b.zoom, current: level, built: { ...b.zoom.built, [level]: { ...b.zoom.built[level], code } } } } : b
      );
      state.lens.active = meta.index;
      break;
    }
    case 'lens_edit_options':
    case 'lens_edit': {
      if (!state.lens?.built?.[meta.index]) break;
      const level = meta.level ?? null;
      // lens_edit_options: the options shown on the program; lens_edit: the program after the picked option, the previous one kept for undo.
      const next = (p) => {
        const { prev: _p, editOptions: _e, ...before } = p;
        return entry.task === 'lens_edit' ? { ...entry.output, prev: before } : { ...p, editOptions: newEditOptions(entry.output, entry.input_vars) };
      };
      state.lens = updateBuilt(state.lens, meta.index, (b) => {
        if (level == null) return next(b);
        const cur = b.zoom?.built[level];
        return cur ? { ...b, zoom: { ...b.zoom, current: level, built: { ...b.zoom.built, [level]: next(cur) } } } : b;
      });
      state.lens.active = meta.index;
      break;
    }
    case 'lens_zoom': {
      if (!state.lens?.built?.[meta.index]) break;
      const known = new Set([...(entry.input_vars.structure?.entities || []), ...(entry.input_vars.structure?.behaviors || [])].map((m) => m.id));
      const ids = cardIds(state.lens?.cards?.[meta.index], known);
      // The artist's own option, added to its level; a finer level under a picked option; or a new zoom (its coarsest level).
      if (meta.customAt != null) {
        const option = zoomLevel(entry.output, ids).list[0];
        const at = meta.customAt;
        if (option) state.lens = { ...updateBuilt(state.lens, meta.index, (b) => updateZoom(b, meta.zoomId, (z) => (z.options[at] ? { ...z, options: { ...z.options, [at]: { ...z.options[at], list: [...z.options[at].list, option] } } } : z))), active: meta.index };
        break;
      }
      if (meta.parent != null) {
        const parent = meta.parent;
        state.lens = { ...updateBuilt(state.lens, meta.index, (b) => updateZoom(b, meta.zoomId, (z) => ({ ...z, current: z.current ?? parent, options: { ...z.options, [parent]: zoomLevel(entry.output, ids) } }))), active: meta.index };
        break;
      }
      const zoom = newZoom(entry.output, { id: meta.zoomId, query: meta.query || '', base: { code: entry.input_vars.code, state: meta.base_state ?? null }, from: entry.input_vars.card ?? null, knownIds: ids });
      state.lens = { ...updateBuilt(state.lens, meta.index, (b) => ({ ...stashZoom(b), zoom })), active: meta.index };
      break;
    }
    case 'lens_zoom_level': {
      // Older logs name the level by its index on a single ladder; it is the same option of the coarsest level.
      const key = String(meta.level);
      state.lens = { ...updateBuilt(state.lens, meta.index, (b) => updateZoom(b, meta.zoomId, (z) => ({ ...z, current: key, built: { ...z.built, [key]: entry.output } }))), active: meta.index };
      break;
    }
    case 'lens_apply': {
      const applied = applyLensResult(state.plan, meta.presetId, entry.output, meta.scope, savedLensOf(state.lens, meta.index, entry.input_vars?.state ?? null));
      state.plan = applied.plan;
      const pos = (state.positions[meta.presetId] ||= {});
      for (const [id, fid] of Object.entries(applied.forkOf)) if (pos[id]) pos[fid] = { ...pos[id] };
      state.outputs[meta.presetId] = { code: renameNodeMarks(entry.output.code, { ...applied.idMap, ...applied.forkOf }), notes: [entry.output.explanation, entry.output.notes].filter(Boolean).join('\n\n') };
      state.lens = null;
      notes.push('Node thumbnails are as they were before this apply; redraw them if needed.');
      break;
    }
  }
  if (meta.presetId && entry.task !== 'thumbnail') state.activeId = meta.presetId;
  return { state, check, notes, openLens };
}

function planState(entry, size) {
  const plan = normalizePlan(entry.output);
  return {
    prompt: entry.input_vars.prompt || '',
    plan,
    activeId: plan.presets[0]?.id || null,
    outputs: {},
    size: size || { w: 800, h: 800 },
    positions: {},
  };
}

function applyThumbnail(state, meta, code) {
  const id = meta.id;
  if (!id) return;
  const plan = state.plan;
  if (meta.scope === 'preset' && meta.presetId) {
    plan.presets = plan.presets.map((p) =>
      p.id !== meta.presetId
        ? p
        : {
            ...p,
            entities: p.entities.map((e) => (e.id === id ? { ...e, override: { ...e.override, thumbnail_code: code } } : e)),
            behaviors: p.behaviors.map((b) => (b.id === id ? { ...b, override: { ...b.override, thumbnail_code: code } } : b)),
          }
    );
    return;
  }
  plan.palette = {
    ...plan.palette,
    entities: plan.palette.entities.map((e) => (e.id === id ? { ...e, thumbnail_code: code } : e)),
    behaviors: plan.palette.behaviors.map((b) => (b.id === id ? { ...b, thumbnail_code: code } : b)),
  };
}

// Older logs: start from the nearest earlier plan log and replay what followed it. When there is none, or
// the chosen call's structure does not belong to that design, rebuild from the structure the call was given.
async function replay(entry, list, readLog) {
  if (entry.task === 'plan') {
    if (!ok(entry)) throw new Error('This design call has no result to restore.');
    return { state: planState(entry), notes: [] };
  }
  const head = previousPlan(entry, list);
  const planEntry = head && (await readLog(head.file));
  const belongs =
    planEntry && ok(planEntry) && (entry.task === 'thumbnail' ? !!findIn(planState(planEntry).plan, entry.input_vars.node?.id) : !!matchPreset(planState(planEntry).plan, entry.input_vars.structure));
  if (belongs) return replayFrom(planEntry, entry, list, readLog);
  return fromStructure(entry);
}

async function replayFrom(planEntry, entry, list, readLog) {
  const notes = [
    'Older log without a state snapshot: rebuilt by replaying the logs since its design. Edits made by hand between calls are not in those logs.',
  ];
  const state = planState(planEntry);
  // Every successful log after the plan, up to and including the chosen one, oldest first.
  const between = list
    .filter((s) => s.ok && s.timestamp > planEntry.timestamp && s.timestamp <= entry.timestamp && s.task !== 'plan' && s.task !== 'check')
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  let lastPreset = null;
  for (const s of between) {
    const e = s.file === entry.file ? entry : await readLog(s.file);
    if (!ok(e)) continue;
    if (e.task === 'thumbnail') {
      const id = e.input_vars.node?.id;
      if (findIn(state.plan, id)) applyThumbnail(state, { id }, e.output.thumbnail_code);
    } else if (e.task === 'generate' || e.task === 'repair') {
      const presetId = matchPreset(state.plan, e.input_vars.structure);
      if (presetId) {
        state.outputs[presetId] = e.output;
        lastPreset = presetId;
      }
    }
  }
  let check = null;
  if (entry.task === 'check' && ok(entry)) {
    const presetId = matchPreset(state.plan, entry.input_vars.structure);
    check = checkState(entry, presetId);
    lastPreset = presetId;
  } else if (entry.task !== 'thumbnail') lastPreset = matchPreset(state.plan, entry.input_vars.structure) || lastPreset;
  if (lastPreset) state.activeId = lastPreset;
  if (!ok(entry)) notes.push(`This call ${entry.cancelled ? 'was cancelled' : 'failed'}; restored what came before it.`);
  return { state, check, notes };
}

// No design log to start from: the call's own input still describes the structure.
// generate / repair / check were given one preset's resolved structure; thumbnail was given the whole design.
function fromStructure(entry) {
  const vars = entry.input_vars || {};
  const structure = typeof vars.structure === 'string' ? safeParse(vars.structure) : vars.structure;
  if (!structure) throw new Error('This log has neither a state snapshot nor a structure to rebuild from.');
  const notes = ['No design log for this call: rebuilt from the structure it was sent. Palette alternatives and other presets are not in it.'];
  let plan;
  if (entry.task === 'thumbnail') {
    plan = normalizePlan(structure);
    notes[0] = 'No design log for this call: rebuilt from the design it was sent. Other thumbnails are not in it.';
  } else {
    const strip = (m, key) => {
      const { [key]: _, ...rest } = m;
      return rest;
    };
    plan = normalizePlan({
      title: structure.title,
      concept: structure.concept,
      palette: {
        entities: (structure.entities || []).map((e) => strip(e, 'members')),
        behaviors: (structure.behaviors || []).map((b) => strip(b, 'targets')),
        alternatives: [],
      },
      presets: [
        {
          id: 'preset_1',
          name: 'Restored',
          concept: structure.concept,
          entities: (structure.entities || []).map((e) => ({ id: e.id, members: e.members || [] })),
          behaviors: (structure.behaviors || []).map((b) => ({ id: b.id, targets: b.targets || [] })),
        },
      ],
    });
  }
  const size = vars.width && vars.height ? { w: Number(vars.width), h: Number(vars.height) } : undefined;
  const state = { ...planState({ output: plan, input_vars: vars }, size), plan };
  const presetId = plan.presets[0]?.id;
  let check = null;
  if (ok(entry)) {
    if (entry.task === 'generate' || entry.task === 'repair') state.outputs[presetId] = entry.output;
    if (entry.task === 'thumbnail') applyThumbnail(state, { id: vars.node?.id }, entry.output.thumbnail_code);
    if (entry.task === 'check') check = checkState(entry, presetId);
  } else notes.push(`This call ${entry.cancelled ? 'was cancelled' : 'failed'}; its result is not included.`);
  return { state, check, notes };
}

function checkState(entry, presetId) {
  return {
    presetId,
    summary: entry.output.summary,
    issues: entry.output.issues,
    basis: JSON.stringify([entry.input_vars.prompt, entry.input_vars.structure]),
  };
}

function findIn(plan, id) {
  return id && [...plan.palette.entities, ...plan.palette.behaviors].some((m) => m.id === id);
}

// Which preset a logged structure was built from: exact match first, then the most shared material ids.
function matchPreset(plan, structure) {
  if (!structure) return null;
  const s = typeof structure === 'string' ? safeParse(structure) : structure;
  if (!s) return null;
  const ids = (x) => new Set([...(x.entities || []), ...(x.behaviors || [])].map((m) => m.id));
  const want = ids(s);
  let best = null;
  let bestScore = 0;
  for (const p of plan.presets) {
    const r = structureForLLM(resolvePreset(plan, p));
    if (JSON.stringify(r) === JSON.stringify(s)) return p.id;
    const have = ids(r);
    let shared = 0;
    for (const id of want) if (have.has(id)) shared++;
    const score = shared / Math.max(want.size, have.size, 1) + (r.concept === s.concept ? 1 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = p.id;
    }
  }
  return bestScore > 0.5 ? best : null;
}

function safeParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
