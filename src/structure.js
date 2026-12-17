// Design model:
//   plan = { title, concept, palette: { entities, behaviors, alternatives }, presets: [preset] }
//   palette materials hold default content (no links).
//   alternative = { id, description, replaces: [materialId], with: [materialId], links: [{ kind, from, to }] }
//     (any types, any counts; empty `replaces` = an addition; empty `links` = carry the replaced materials' links over)
//   preset = { id, name, concept, entities: [{ id, members }], behaviors: [{ id, targets }] }
//     A preset only assembles palette materials (which ones, how they link); it never changes their content.
//   canvas = { id: 'canvas', name, concept, from, entities, behaviors }: what the artist is working on, shaped like a preset.
//     Loading a preset copies its assembly onto the canvas (from = that preset's id); editing the canvas never changes a preset.
//     The output, the lens, the conflict check and undo belong to the canvas.

export const TAGS = ['temporal', 'spatial', 'stylistic', 'user-interaction'];
export const PRESET_COUNT = 2;

export const CANVAS = 'canvas';

export function emptyPlan() {
  return { title: '', concept: '', palette: { entities: [], behaviors: [], alternatives: [] }, presets: [], canvas: canvasFrom(null) };
}

// The canvas with a preset's assembly on it (an empty canvas for null).
export function canvasFrom(preset) {
  return {
    id: CANVAS,
    name: 'Canvas',
    concept: preset?.concept || '',
    from: preset?.id || null,
    entities: structuredClone(preset?.entities || []),
    behaviors: structuredClone(preset?.behaviors || []),
  };
}

// Same materials and links (order aside): whether the canvas still shows its preset as loaded.
export function sameAssembly(a, b) {
  if (!a || !b) return false;
  const key = (x) => JSON.stringify([[...x.entities.map((e) => `${e.id}<${[...e.members].sort()}`)].sort(), [...x.behaviors.map((v) => `${v.id}>${[...v.targets].sort()}`)].sort()]);
  return key(a) === key(b);
}

function uniqueIdMaker(seen = new Set()) {
  return (id, fallback = 'node') => {
    const base = String(id || fallback).trim().replace(/\s+/g, '_') || fallback;
    let out = base;
    let i = 2;
    while (seen.has(out)) out = `${base}_${i++}`;
    seen.add(out);
    return out;
  };
}

// Cleans a plan from the model: unique ids, links only to materials that exist in the same preset.
export function normalizePlan(raw) {
  const uniq = uniqueIdMaker();
  const strip = ({ alternative_to, ...m }) => m;
  const entities = (raw.palette?.entities || []).map((e) => ({ ...strip(e), id: uniq(e.id) }));
  const behaviors = (raw.palette?.behaviors || []).map((b) => ({ ...strip(b), id: uniq(b.id), tags: b.tags || [] }));
  const eIds = new Set(entities.map((e) => e.id));
  const bIds = new Set(behaviors.map((b) => b.id));
  const isMaterial = (id) => eIds.has(id) || bIds.has(id);
  const alternatives = (raw.palette?.alternatives || [])
    .map((a) => ({
      id: uniq(a.id, 'alt'),
      description: a.description || '',
      replaces: [...new Set(a.replaces || [])].filter(isMaterial),
      with: [...new Set(a.with || [])].filter(isMaterial),
      links: (a.links || []).filter((l) => (l.kind === 'target' ? bIds.has(l.from) : eIds.has(l.from)) && eIds.has(l.to) && l.from !== l.to),
    }))
    .filter((a) => a.replaces.length || a.with.length);

  const presetUniq = uniqueIdMaker();
  const presets = (raw.presets || []).map((p, i) => {
    const pe = dedupe((p.entities || []).filter((e) => eIds.has(e.id)));
    const inPreset = new Set(pe.map((e) => e.id));
    return {
      id: presetUniq(p.id, `preset_${i + 1}`),
      name: p.name || `Preset ${i + 1}`,
      concept: p.concept || '',
      entities: pe.map((e) => ({
        id: e.id,
        members: [...new Set(e.members || [])].filter((m) => inPreset.has(m) && m !== e.id),
      })),
      behaviors: dedupe((p.behaviors || []).filter((b) => bIds.has(b.id))).map((b) => ({
        id: b.id,
        targets: [...new Set(b.targets || [])].filter((t) => inPreset.has(t)),
      })),
    };
  });
  for (const e of entities) if (presets.some((p) => p.entities.some((x) => x.id === e.id && x.members.length))) e.kind = 'collection';
  if (!presets.length) presets.push(blankPreset([]));
  return { title: raw.title || '', concept: raw.concept || '', palette: { entities, behaviors, alternatives }, presets, canvas: canvasFrom(presets[0]) };
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((x) => (seen.has(x.id) ? false : seen.add(x.id)));
}

export function blankPreset(existing, name) {
  const ids = new Set(existing.map((p) => p.id));
  let i = 1;
  while (ids.has(`preset_${i}`)) i++;
  return { id: `preset_${i}`, name: name || `Preset ${i}`, concept: '', entities: [], behaviors: [] };
}

export function findMaterial(plan, id) {
  const entity = plan.palette.entities.find((e) => e.id === id);
  if (entity) return { item: entity, type: 'entity' };
  const behavior = plan.palette.behaviors.find((b) => b.id === id);
  if (behavior) return { item: behavior, type: 'behavior' };
  return null;
}

export function addPaletteMaterial(plan, type, item) {
  const key = type === 'entity' ? 'entities' : 'behaviors';
  return { ...plan, palette: { ...plan.palette, [key]: [...plan.palette[key], item] } };
}

export function revisePaletteMaterial(plan, original, type, result) {
  const key = type === 'entity' ? 'entities' : 'behaviors';
  const fields = type === 'entity' ? ['name', 'description', 'appearance'] : ['name', 'description', 'tags', 'mechanism'];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const items = plan.palette[key].map((item) => {
    if (item.id !== original.id) return item;
    // Keep any manual fields edited after the request started.
    const changed = fields.filter((field) => same(item[field], original[field]) && !same(item[field], result[field]));
    if (!changed.length) return item;
    const patch = Object.fromEntries(changed.map((field) => [field, result[field]]));
    return { ...item, ...patch, thumbnail_code: changed.some((field) => field !== 'name') ? null : item.thumbnail_code };
  });
  return { ...plan, palette: { ...plan.palette, [key]: items } };
}

export function presetHas(preset, id) {
  return !!preset && (preset.entities.some((e) => e.id === id) || preset.behaviors.some((b) => b.id === id));
}

// The canvas or a preset joined with palette content: { title, concept, entities: [...material, members], behaviors: [...material, targets] }.
export function resolvePreset(plan, preset) {
  if (!preset) return { title: plan.title, concept: plan.concept, entities: [], behaviors: [] };
  const eMap = new Map(plan.palette.entities.map((e) => [e.id, e]));
  const bMap = new Map(plan.palette.behaviors.map((b) => [b.id, b]));
  return {
    title: plan.title,
    concept: preset.concept || plan.concept,
    entities: preset.entities.filter((e) => eMap.has(e.id)).map((e) => ({ ...eMap.get(e.id), members: e.members })),
    behaviors: preset.behaviors.filter((b) => bMap.has(b.id)).map((b) => ({ ...bMap.get(b.id), targets: b.targets })),
  };
}

// Alternatives that involve a material, on either side.
export function alternativesOf(plan, id) {
  return plan.palette.alternatives.filter((a) => a.replaces.includes(id) || a.with.includes(id));
}

// An alternative can be applied when something of `with` is missing and (for a replacement) something of `replaces` is there.
export function canApply(preset, alt) {
  if (!preset) return false;
  const brings = alt.with.some((id) => !presetHas(preset, id));
  const takes = alt.replaces.some((id) => presetHas(preset, id));
  return alt.replaces.length ? takes || brings : brings;
}

export function presetEntry(preset, id) {
  return preset?.entities.find((e) => e.id === id) || preset?.behaviors.find((b) => b.id === id) || null;
}

export function presetLinks(preset) {
  const links = [];
  for (const b of preset.behaviors) for (const t of b.targets) links.push(['t', b.id, t]);
  for (const e of preset.entities) for (const m of e.members) links.push(['m', m, e.id]);
  return links;
}

// Applies an alternative to a preset: the `replaces` materials leave, the `with` materials join.
// If the alternative lists `links`, those are made (where both ends are in the preset). Otherwise links that touched
// a leaving material are carried to the incoming materials of the fitting type (behavior end -> incoming behaviors,
// entity end -> incoming entities); links that have no fitting end are dropped.
export function applyAlternative(plan, preset, alt) {
  const typeOf = (id) => findMaterial(plan, id)?.type;
  const removed = alt.replaces.filter((id) => presetHas(preset, id) && !alt.with.includes(id));
  const incoming = alt.with.filter((id) => !presetHas(preset, id) && typeOf(id));
  const inE = alt.with.filter((id) => typeOf(id) === 'entity');
  const inB = alt.with.filter((id) => typeOf(id) === 'behavior');
  const gone = new Set(removed);
  const carried = presetLinks(preset).filter(([, f, t]) => gone.has(f) || gone.has(t));

  let next = preset;
  for (const id of incoming) next = addToPreset(plan, next, id);
  const explicit = alt.links || [];
  for (const l of explicit) {
    const kind = l.kind === 'target' ? 't' : 'm';
    if (!gone.has(l.from) && !gone.has(l.to) && presetHas(next, l.from) && presetHas(next, l.to)) next = addLink(next, kind, l.from, l.to);
  }
  for (const [kind, from, to] of explicit.length ? [] : carried) {
    const froms = gone.has(from) ? (kind === 't' ? inB : inE) : [from];
    const tos = gone.has(to) ? inE : [to];
    for (const f of froms)
      for (const t of tos) if (f !== t && !gone.has(f) && !gone.has(t) && presetHas(next, f) && presetHas(next, t)) next = addLink(next, kind, f, t);
  }
  next = removeFromPreset(next, removed);
  return { preset: next, removed, incoming };
}

// A fork's saved lenses (program code) are for the artist to reopen, not for the model.
const stripThumb = ({ thumbnail_code, lenses, ...rest }) => rest;

// What the model sees for generate/repair/check and the lens: the canvas as one graph, without thumbnail code.
export function structureForLLM(resolved) {
  return { title: resolved.title, concept: resolved.concept, entities: resolved.entities.map(stripThumb), behaviors: resolved.behaviors.map(stripThumb) };
}

// What the model sees for thumbnails: the whole design, without thumbnail code.
export function designForLLM(plan) {
  return {
    title: plan.title,
    concept: plan.concept,
    palette: {
      entities: plan.palette.entities.map(stripThumb),
      behaviors: plan.palette.behaviors.map(stripThumb),
      alternatives: plan.palette.alternatives,
    },
    presets: plan.presets,
    canvas: plan.canvas,
  };
}

export function stripNode(node) {
  return stripThumb(node);
}

// Temporal behaviors affecting this collection directly or through any of its members in one assembly.
export function collectionMotion(graph, id) {
  const entities = new Map(graph.entities.map((entity) => [entity.id, entity]));
  if (entities.get(id)?.kind !== 'collection') return null;
  const members = new Set();
  const pending = [id];
  for (const member of pending) {
    if (members.has(member) || !entities.has(member)) continue;
    members.add(member);
    pending.push(...entities.get(member).members);
  }
  const behaviors = graph.behaviors.filter((behavior) => behavior.tags.includes('temporal') && behavior.targets.some((target) => members.has(target)));
  if (!behaviors.length) return null;
  return {
    entities: [...members].map((member) => stripThumb(entities.get(member))),
    behaviors: behaviors.map(stripThumb),
  };
}

export function newMaterialId(plan, prefix) {
  const ids = new Set([...plan.palette.entities, ...plan.palette.behaviors, ...plan.palette.alternatives].map((n) => n.id));
  let i = 1;
  while (ids.has(`${prefix}_${i}`)) i++;
  return `${prefix}_${i}`;
}

// Every link that the canvas or any preset makes, as [kind, from, to]: ['t', behavior, entity] or ['m', member, collection].
export function allLinks(plan) {
  return [plan.canvas, ...plan.presets].filter(Boolean).flatMap(presetLinks);
}

// Adds a material to the canvas (or a preset), carrying over links made elsewhere between it and materials already there.
export function addToPreset(plan, preset, id) {
  const found = findMaterial(plan, id);
  if (!found || presetHas(preset, id)) return preset;
  let next =
    found.type === 'entity'
      ? { ...preset, entities: [...preset.entities, { id, members: [] }] }
      : { ...preset, behaviors: [...preset.behaviors, { id, targets: [] }] };
  for (const [kind, from, to] of allLinks(plan)) {
    if (from !== id && to !== id) continue;
    if (!presetHas(next, from) || !presetHas(next, to)) continue;
    next = addLink(next, kind, from, to);
  }
  return next;
}

export function addLink(preset, kind, from, to) {
  if (kind === 't')
    return { ...preset, behaviors: preset.behaviors.map((b) => (b.id === from && !b.targets.includes(to) ? { ...b, targets: [...b.targets, to] } : b)) };
  return { ...preset, entities: preset.entities.map((e) => (e.id === to && !e.members.includes(from) ? { ...e, members: [...e.members, from] } : e)) };
}

export function removeLink(preset, kind, from, to) {
  if (kind === 't') return { ...preset, behaviors: preset.behaviors.map((b) => (b.id === from ? { ...b, targets: b.targets.filter((t) => t !== to) } : b)) };
  return { ...preset, entities: preset.entities.map((e) => (e.id === to ? { ...e, members: e.members.filter((m) => m !== from) } : e)) };
}

export function removeFromPreset(preset, ids) {
  const gone = new Set(ids);
  return {
    ...preset,
    entities: preset.entities.filter((e) => !gone.has(e.id)).map((e) => ({ ...e, members: e.members.filter((m) => !gone.has(m)) })),
    behaviors: preset.behaviors.filter((b) => !gone.has(b.id)).map((b) => ({ ...b, targets: b.targets.filter((t) => !gone.has(t)) })),
  };
}

// Columns: outer collections | inner collections | primitive entities | behaviors.
export function autoLayout(graph) {
  const byId = new Map(graph.entities.map((e) => [e.id, e]));
  const depthCache = new Map();
  const depth = (id, stack = new Set()) => {
    if (depthCache.has(id)) return depthCache.get(id);
    if (stack.has(id)) return 0;
    stack.add(id);
    const e = byId.get(id);
    const d = e?.members?.length ? 1 + Math.max(...e.members.map((m) => depth(m, stack))) : Number(e?.kind === 'collection');
    stack.delete(id);
    depthCache.set(id, d);
    return d;
  };
  const entityColumns = [];
  for (const e of graph.entities) (entityColumns[depth(e.id)] ||= []).push(e.id);
  const columns = [...entityColumns.filter(Boolean).reverse(), graph.behaviors.map((b) => b.id)];
  const SPACING_Y = 250;
  const SPACING_X = 330;
  const tallest = Math.max(1, ...columns.map((c) => c.length));
  const pos = {};
  columns.forEach((col, ci) => {
    const offset = ((tallest - col.length) * SPACING_Y) / 2;
    col.forEach((id, ri) => (pos[id] = { x: ci * SPACING_X, y: offset + ri * SPACING_Y }));
  });
  return pos;
}
