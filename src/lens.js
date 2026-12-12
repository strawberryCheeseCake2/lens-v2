// Lens: pure helpers shared by the app and by history restore.
//
// lens session = { presetId, concern, annotation, analysis, cards, built: { [cardIndex]: { code, explanation } }, active }
// annotation = the artist's marks on the artwork with the concern, or null (see src/annotate.js)
// card = { title, summary, node_ids, inspect: { name, shows }, tools: [{ name, gesture, effect, node_ids }], thumbnail }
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

// Keeps only node ids that exist in the structure the cards were made for.
export function normalizeCards(result, knownIds) {
  const known = (ids) => [...new Set((ids || []).filter((id) => knownIds.has(id)))];
  return {
    analysis: result.analysis || '',
    cards: (result.cards || []).map((c) => ({
      title: c.title || 'Untitled lens',
      summary: c.summary || '',
      node_ids: known(c.node_ids),
      inspect: c.inspect || null,
      tools: (c.tools || []).map((t) => ({ ...t, node_ids: known(t.node_ids) })),
      thumbnail: c.thumbnail || '',
    })),
  };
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
// scope 'preset': content changes become this preset's overrides; 'palette': they change the palette defaults
// (and drop this preset's overrides of the same fields so the change shows here).
// Returns { plan, changed: [ids whose content changed or are new], idMap: { modelId: finalId } }.
export function applyLensResult(plan, presetId, result, scope = 'preset') {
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

  let palette = {
    ...plan.palette,
    entities: [...plan.palette.entities, ...additions.filter((a) => a.type === 'entity').map((a) => a.item)],
    behaviors: [...plan.palette.behaviors, ...additions.filter((a) => a.type === 'behavior').map((a) => a.item)],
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
    const removals = (result.removals || []).map(resolveId).filter((id) => !additions.some((a) => a.item.id === id));
    if (removals.length) next = removeFromPreset(next, removals);

    // Links: complete new member / target lists, only to entities in this preset.
    const inPreset = new Set(next.entities.map((e) => e.id));
    const linkOf = new Map((result.links || []).map((l) => [resolveId(l.id), [...new Set((l.linked || []).map(resolveId))]]));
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

  const changed = [...patches.keys(), ...additions.map((a) => a.item.id)];
  return { plan: { ...plan, palette, presets }, changed, idMap };
}
