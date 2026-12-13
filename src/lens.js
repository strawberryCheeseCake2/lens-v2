// Lens: pure helpers shared by the app and by history restore.
//
// lens session = { presetId, concern, annotation, analysis, cards, built: { [cardIndex]: { code, explanation, zoom?, zoomHistory? } }, active }
// zoom (semantic zoom of a built lens) = { id, query, axis, levels, suggested, current, base: { code, state }, built: { [level]: { code, explanation } } }
//   levels: most abstract first, each { name, summary, node_ids, inspect, tools, thumbnail }; suggested: the level the model
//   recommends first; current: the level picked (null until the artist picks one; then the base program is shown); base: the program zoomed from and what
//   the artist had set in it (capture() JSON text or null). Every level is built as edits to base.code.
// annotation = the artist's marks on the artwork with the concern, or null (see src/annotate.js)
// card = { title, summary, node_ids, new_nodes: [{ type, id, name, summary }], new_links: [{ kind, from, to }], inspect: { name, shows },
//          tools: [{ name, gesture, effect, node_ids }], thumbnail }   new_nodes: what the card would add (ghosts until applied)
import { cleanOverride, removeFromPreset } from './structure.js';

const MAX_SVG = 8000;

// Thumbnails are shown through <img>, where SVG cannot run scripts; still keep only plain, self-contained markup.
export function svgDataUrl(value) {
  if (typeof value !== 'string') return '';
  let svg = value.trim();
  if (!/^<svg[\s>]/i.test(svg) || !/<\/svg>$/i.test(svg) || svg.length > MAX_SVG) return '';
  if (/<script|<foreignObject|\son\w+\s*=|(?:href|src)\s*=\s*(?!["']?#)/i.test(svg)) return '';
  if (!/\sxmlns=/.test(svg.slice(0, svg.indexOf('>')))) svg = svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// Keeps only node ids that exist in the structure the cards were made for, or that the card itself proposes.
export function normalizeCards(result, knownIds) {
  return {
    analysis: result.analysis || '',
    cards: (result.cards || []).map((c) => {
      const proposed = newNodesOf(c, knownIds);
      const ids = new Set([...knownIds, ...proposed.new_nodes.map((n) => n.id)]);
      const known = (list) => [...new Set((list || []).filter((id) => ids.has(id)))];
      return {
        title: c.title || 'Untitled lens',
        summary: c.summary || '',
        node_ids: known(c.node_ids),
        ...proposed,
        inspect: c.inspect || null,
        tools: knownTools(c.tools, known),
        thumbnail: c.thumbnail || '',
      };
    }),
  };
}

// The nodes a card would add (shown as ghosts until applied): new ids only, links that touch one of them.
function newNodesOf(card, knownIds) {
  const new_nodes = [];
  const seen = new Set();
  for (const n of card.new_nodes || []) {
    const id = String(n.id || '').trim().replace(/\W+/g, '_');
    if (!id || knownIds.has(id) || seen.has(id) || !['entity', 'behavior'].includes(n.type)) continue;
    seen.add(id);
    new_nodes.push({ type: n.type, id, name: n.name || id, summary: n.summary || '' });
  }
  const ok = (id) => knownIds.has(id) || seen.has(id);
  const new_links = (card.new_links || []).filter((l) => ['target', 'member'].includes(l.kind) && l.from !== l.to && ok(l.from) && ok(l.to) && (seen.has(l.from) || seen.has(l.to)));
  return { new_nodes, new_links: new_links.map(({ kind, from, to }) => ({ kind, from, to })) };
}

// Ids a card's lens may name: the structure's and the card's proposed nodes.
export function cardIds(card, knownIds) {
  return new Set([...knownIds, ...(card?.new_nodes || []).map((n) => n.id)]);
}

function knownTools(tools, known) {
  return (tools || []).map((t) => ({ ...t, node_ids: known(t.node_ids) }));
}

export function newZoom(result, { query, base, knownIds }) {
  const known = (ids) => [...new Set((ids || []).filter((id) => knownIds.has(id)))];
  const levels = (result.levels || []).map((l) => ({
    name: l.name || 'Level',
    summary: l.summary || '',
    node_ids: known(l.node_ids),
    inspect: l.inspect || null,
    tools: knownTools(l.tools, known),
    thumbnail: l.thumbnail || '',
  }));
  const start = Math.min(Math.max(0, Math.round(Number(result.start) || 0)), Math.max(0, levels.length - 1));
  // A vague query comes back as aspects to choose from instead of levels; picking one zooms again on it.
  const aspects = levels.length ? [] : (result.aspects || []).filter((a) => a?.axis).map((a) => ({ axis: a.axis, summary: a.summary || '', thumbnail: a.thumbnail || '' }));
  return {
    id: Math.random().toString(36).slice(2),
    query,
    axis: result.axis || query || '',
    aspects,
    levels,
    suggested: start,
    current: null,
    base,
    built: {},
  };
}

// Zooms left are kept on the built card (zoomHistory, most recent first) so they can be revisited as they were.
const ZOOM_HISTORY = 8;
export function stashZoom(b) {
  const { zoom, ...rest } = b;
  if (!zoom) return b;
  return { ...rest, zoomHistory: [zoom, ...(b.zoomHistory || []).filter((z) => z.id !== zoom.id)].slice(0, ZOOM_HISTORY) };
}
export function revisitZoom(b, id) {
  const z = (b.zoomHistory || []).find((x) => x.id === id);
  if (!z) return b;
  const s = stashZoom(b);
  return { ...s, zoom: z, zoomHistory: s.zoomHistory.filter((x) => x.id !== id) };
}
export function forgetZoom(b, id) {
  return { ...b, zoomHistory: (b.zoomHistory || []).filter((x) => x.id !== id) };
}
// Applies fn to the zoom with this id, whether it is the one shown or a past one.
export function updateZoom(b, id, fn) {
  if (b.zoom?.id === id) return { ...b, zoom: fn(b.zoom) };
  if (b.zoomHistory?.some((z) => z.id === id)) return { ...b, zoomHistory: b.zoomHistory.map((z) => (z.id === id ? fn(z) : z)) };
  return b;
}

// The program shown for a built card: the card's own lens; when zoomed, the picked level's (null while it is being built),
// or, before any level is picked, the program zoomed from (marked `base`).
export function shownProgram(built) {
  if (!built) return null;
  const z = built.zoom;
  if (!z) return built;
  if (z.current == null) return { code: z.base.code, explanation: '', base: true };
  return z.built[z.current] || null;
}

// Options for changing the tools of a program, laid out before any is built (lens_edit_options).
// vars: what the options were asked with, reused to build the one picked; suggested: the recommended option; picked: the one being built.
export function newEditOptions(result, vars) {
  const options = (result.options || []).map((o) => ({ name: o.name || 'Option', summary: o.summary || '', change: o.change || '', thumbnail: o.thumbnail || '' }));
  const start = Math.min(Math.max(0, Math.round(Number(result.start) || 0)), Math.max(0, options.length - 1));
  return { id: Math.random().toString(36).slice(2), vars, options, suggested: start, picked: null };
}

// What the model sees of the lens currently shown: the card, plus the zoom level when zoomed.
export function shownCardForLLM(card, built) {
  const z = built?.zoom;
  if (!z || z.current == null) return cardForLLM(card);
  return { ...cardForLLM(card), zoom: { axis: z.axis, level: z.levels[z.current] } };
}

// Returns the session with built[index] replaced by fn(built[index]) (unchanged when there is none).
export function updateBuilt(session, index, fn) {
  const b = session?.built?.[index];
  if (!b) return session;
  return { ...session, built: { ...session.built, [index]: fn(b) } };
}

export function newLensSession(presetId, concern, ideas, annotation = null) {
  return { presetId, concern, annotation, analysis: ideas.analysis, cards: ideas.cards, built: {}, active: null };
}

// What the model sees of a card when building or applying it.
export function cardForLLM(card) {
  const { thumbnail, ...rest } = card;
  return rest;
}

// Applies a lens_apply result to one preset.
// scope 'fork' (what Apply does): each changed node is forked into a new palette node that replaces it in this preset;
// the original stays in the palette unchanged. Older logs: 'preset' = content changes become this preset's overrides;
// 'palette' = they change the palette defaults (and drop this preset's overrides of the same fields).
// Returns { plan, changed: [ids whose content changed or are new], idMap: { modelId: finalId }, forkOf: { id: forkId } }.
export function applyLensResult(plan, presetId, result, scope = 'preset', saved = null) {
  const used = new Set([...plan.palette.entities, ...plan.palette.behaviors, ...plan.palette.alternatives].map((m) => m.id));
  const typeOf = new Map([...plan.palette.entities.map((e) => [e.id, 'entity']), ...plan.palette.behaviors.map((b) => [b.id, 'behavior'])]);

  // New materials get ids that do not collide with anything in the palette.
  const idMap = {};
  const additions = [];
  for (const a of result.additions || []) {
    const base = String(a.id || a.type).trim().replace(/\W+/g, '_') || a.type;
    let id = base;
    for (let i = 2; used.has(id); i++) id = `${base}_${i}`;
    used.add(id);
    idMap[a.id] = id;
    typeOf.set(id, a.type);
    const common = { id, name: a.name || id, description: a.description || '', thumbnail_code: '' };
    if (a.artist_data) common.artist_data = a.artist_data;
    additions.push(
      a.type === 'entity'
        ? { type: 'entity', item: { ...common, kind: a.kind || 'primitive', appearance: a.appearance || '' } }
        : { type: 'behavior', item: { ...common, tags: a.tags || [], mechanism: a.mechanism || '' } }
    );
  }
  const resolveId = (id) => idMap[id] || id;

  // Content changes per existing material, only the fields that apply to its type.
  const patches = new Map();
  for (const u of result.updates || []) {
    const type = typeOf.get(u.id);
    if (!type || idMap[u.id]) continue;
    const patch = {};
    const take = (k) => {
      if (u[k] != null) patch[k] = u[k];
    };
    ['name', 'description', 'artist_data'].forEach(take);
    if (type === 'entity') ['appearance', 'kind'].forEach(take);
    else ['mechanism', 'tags'].forEach(take);
    if (Object.keys(patch).length) patches.set(u.id, { type, patch: { ...(patches.get(u.id)?.patch || {}), ...patch } });
  }

  // 'fork': each changed node becomes a new palette node (its content in this preset plus the change); the original
  // stays in the palette as it was, and this preset uses the fork in its place, with the same links.
  const forkOf = {};
  const forks = [];
  if (scope === 'fork') {
    const current = plan.presets.find((p) => p.id === presetId);
    for (const [id, { type, patch }] of patches) {
      const base = findPaletteItem(plan, type, id);
      const entry = current?.[type === 'entity' ? 'entities' : 'behaviors'].find((x) => x.id === id);
      if (!base || !entry) continue;
      const root = base.forked_from || id;
      let fid = `${root}_fork`;
      let n = 1;
      for (let i = 2; used.has(fid); i++) (fid = `${root}_fork${i}`), (n = i);
      used.add(fid);
      const item = { ...base, ...entry.override, ...patch, id: fid, forked_from: root };
      // The fork's number, as in its id, after the name (without the number of the fork it came from).
      item.name = `${String(item.name || root).replace(/\s*\(\d+\)$/, '')} (${n})`;
      if (item.artist_data === '') delete item.artist_data;
      delete item.lens;
      delete item.lenses;
      forkOf[id] = fid;
      forks.push({ type, item, inherited: lensesOf(base) });
    }
    // Every fork keeps the lens it came from, newest first, after the lenses of the node it was forked from,
    // so the tools of each can be opened again.
    const lens = saved ? mapSavedLens(saved, forkOf) : null;
    for (const f of forks) {
      const lenses = [...(lens ? [lens] : []), ...f.inherited.map((l) => mapSavedLens(l, forkOf))];
      delete f.inherited;
      if (lenses.length) f.item.lenses = lenses;
    }
  }
  const forkId = (id) => forkOf[id] || id;

  let palette = {
    ...plan.palette,
    entities: [...plan.palette.entities, ...[...forks, ...additions].filter((a) => a.type === 'entity').map((a) => a.item)],
    behaviors: [...plan.palette.behaviors, ...[...forks, ...additions].filter((a) => a.type === 'behavior').map((a) => a.item)],
  };
  if (scope === 'palette') {
    const fix = (m) => {
      const p = patches.get(m.id);
      if (!p) return m;
      const next = { ...m, ...p.patch };
      if (p.patch.artist_data === '') delete next.artist_data;
      return next;
    };
    palette = { ...palette, entities: palette.entities.map(fix), behaviors: palette.behaviors.map(fix) };
  }

  const presets = plan.presets.map((p) => {
    if (p.id !== presetId) return p;
    const overrideOf = (type, entry) => {
      const pt = patches.get(entry.id);
      if (!pt) return entry.override;
      if (forkOf[entry.id]) return {};
      if (scope === 'preset') return cleanOverride(type, { ...entry.override, ...pt.patch });
      const rest = { ...entry.override };
      for (const k of Object.keys(pt.patch)) delete rest[k];
      return cleanOverride(type, rest);
    };
    let next = {
      ...p,
      entities: [
        ...p.entities.map((e) => ({ ...e, override: overrideOf('entity', e) })),
        ...additions.filter((a) => a.type === 'entity' && !p.entities.some((e) => e.id === a.item.id)).map((a) => ({ id: a.item.id, members: [], override: {} })),
      ],
      behaviors: [
        ...p.behaviors.map((b) => ({ ...b, override: overrideOf('behavior', b) })),
        ...additions.filter((a) => a.type === 'behavior').map((a) => ({ id: a.item.id, targets: [], override: {} })),
      ],
    };
    if (scope === 'fork') {
      next = {
        ...next,
        entities: next.entities.map((e) => ({ ...e, id: forkId(e.id), members: e.members.map(forkId) })),
        behaviors: next.behaviors.map((b) => ({ ...b, id: forkId(b.id), targets: b.targets.map(forkId) })),
      };
    }
    const removals = (result.removals || []).map((x) => forkId(resolveId(x))).filter((id) => !additions.some((a) => a.item.id === id));
    if (removals.length) next = removeFromPreset(next, removals);

    // Links: complete new member / target lists, only to entities in this preset.
    const inPreset = new Set(next.entities.map((e) => e.id));
    const linkOf = new Map((result.links || []).map((l) => [forkId(resolveId(l.id)), [...new Set((l.linked || []).map((x) => forkId(resolveId(x))))]]));
    next = {
      ...next,
      entities: next.entities.map((e) => (linkOf.has(e.id) ? { ...e, members: linkOf.get(e.id).filter((m) => inPreset.has(m) && m !== e.id) } : e)),
      behaviors: next.behaviors.map((b) => (linkOf.has(b.id) ? { ...b, targets: linkOf.get(b.id).filter((t) => inPreset.has(t)) } : b)),
    };
    return next;
  });

  // An entity that now has members is a collection.
  const preset = presets.find((p) => p.id === presetId);
  const grouped = new Set((preset?.entities || []).filter((e) => e.members.length).map((e) => e.id));
  palette = { ...palette, entities: palette.entities.map((e) => (grouped.has(e.id) && e.kind !== 'collection' && !preset.entities.find((x) => x.id === e.id)?.override?.kind ? { ...e, kind: 'collection' } : e)) };

  const changed = [...[...patches.keys()].map(forkId), ...additions.map((a) => a.item.id)];
  return { plan: { ...plan, palette, presets }, changed, idMap, forkOf };
}

// The lens an apply came from, as a fork keeps it: the card as shown (a zoom level folded in), the program shown
// (without its zoom, edit options or undo), and what the artist had set with its tools when they applied.
export function savedLensOf(session, index, state) {
  const card = session?.cards?.[index];
  const built = session?.built?.[index];
  const program = shownProgram(built);
  if (!card || !program || program.base) return null;
  const z = built.zoom;
  const level = z && z.current != null ? z.levels[z.current] : null;
  const shownCard = level
    ? { ...card, title: `${card.title} · ${level.name}`, summary: level.summary, node_ids: level.node_ids, inspect: level.inspect, tools: level.tools, thumbnail: level.thumbnail || card.thumbnail }
    : card;
  const { prev, editOptions, zoom, zoomHistory, base, ...prog } = program;
  return { concern: session.concern || '', card: shownCard, program: prog, state: state ?? null, saved_at: new Date().toISOString() };
}

// The lenses saved with a node, newest first (older plans kept one, as `lens`).
export function lensesOf(item) {
  return item?.lenses || (item?.lens ? [item.lens] : []);
}

// A patch for the node that removes its saved lens at `index`.
export function withoutLens(item, index) {
  const lenses = lensesOf(item).filter((_, i) => i !== index);
  return { lens: undefined, lenses: lenses.length ? lenses : undefined };
}

function mapSavedLens(saved, map) {
  const m = (ids) => (ids || []).map((id) => map[id] || id);
  const card = { ...saved.card, node_ids: m(saved.card.node_ids), tools: (saved.card.tools || []).map((t) => ({ ...t, node_ids: m(t.node_ids) })) };
  return { ...saved, card, program: { ...saved.program, code: renameNodeMarks(saved.program.code, map) }, id_map: { ...(saved.id_map || {}), ...map } };
}

// A lens session that opens a fork's saved lens, built and active.
export function sessionFromSaved(presetId, lens) {
  return { presetId, concern: lens.concern, annotation: null, analysis: '', cards: [lens.card], built: { 0: { ...lens.program } }, active: 0, saved: true, id_map: lens.id_map || {} };
}

function findPaletteItem(plan, type, id) {
  return plan.palette[type === 'entity' ? 'entities' : 'behaviors'].find((m) => m.id === id);
}

// Renames node ids in a sketch (new ids, forks) so the code points at the nodes now in the preset: the `// [node_id]`
// marks, and the keys of ARTIST_DATA (its declaration, one node per line, and `ARTIST_DATA.id` / `ARTIST_DATA["id"]`).
export function renameNodeMarks(code, map) {
  const ids = Object.keys(map || {}).filter((k) => map[k] && map[k] !== k);
  if (!code || !ids.length) return code;
  const to = (id) => map[id] || id;
  let out = code.replace(/\[([A-Za-z0-9_\-]+)\]/g, (m, id) => (map[id] ? `[${map[id]}]` : m));
  out = out.replace(/\bARTIST_DATA\.([A-Za-z_$][\w$]*)/g, (m, id) => `ARTIST_DATA.${to(id)}`);
  out = out.replace(/\bARTIST_DATA\[\s*(["'])([\w-]+)\1\s*\]/g, (m, q, id) => `ARTIST_DATA[${q}${to(id)}${q}]`);
  out = out.replace(/(const ARTIST_DATA = \{\n)([\s\S]*?)(\n\};)/, (m, a, body, b) => a + body.replace(/^ {2}"([\w-]+)":/gm, (x, id) => `  "${to(id)}":`) + b);
  return out;
}
