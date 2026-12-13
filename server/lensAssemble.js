// Builds the lens program from the current sketch plus the model's declaration-level edits,
// so the model writes only what changes instead of the whole artwork again.
//
// edits: [{ target, code }]
//   target "name"         — a top-level function, class, or variable of the sketch: `code` replaces
//                            that whole statement (for `let a, b;` either name targets the statement).
//   target "Class.method" — one method of a top-level class (use "constructor" for the constructor).
//   An empty `code` removes the declaration. A target the sketch does not have is added as new code.
// added: new top-level code, inserted before the sketch's first function or class
//   (after its leading globals), so it can use those globals and the functions can use it.
import { parse } from '@babel/parser';

export function assembleLens(base, edits = [], added = '') {
  const ast = parse(base, { sourceType: 'script', allowReturnOutsideFunction: true });
  const body = ast.program.body;
  const targets = new Map(); // name -> { start, end }

  for (const node of body) {
    if (node.type === 'FunctionDeclaration' && node.id) targets.set(node.id.name, node);
    else if (node.type === 'ClassDeclaration' && node.id) {
      targets.set(node.id.name, node);
      for (const m of node.body.body) {
        const key = m.key?.name ?? m.key?.value;
        if (key != null && !m.computed) targets.set(`${node.id.name}.${key}`, m);
      }
    } else if (node.type === 'VariableDeclaration') {
      for (const d of node.declarations) for (const name of patternNames(d.id)) targets.set(name, node);
    }
  }

  // Group edits by the source range they replace; edits nested inside another replaced range are dropped.
  const byRange = new Map();
  const extra = [];
  for (const { target, code } of edits) {
    const node = targets.get(String(target).trim());
    if (!node) {
      if (code?.trim()) extra.push(code);
      continue;
    }
    const key = `${node.start}:${node.end}`;
    const slot = byRange.get(key) || { start: node.start, end: node.end, codes: [] };
    if (!slot.codes.includes(code)) slot.codes.push(code);
    byRange.set(key, slot);
  }
  const ranges = [...byRange.values()].sort((a, b) => a.start - b.start || b.end - a.end);
  const kept = [];
  for (const r of ranges) {
    if (kept.length && r.start < kept[kept.length - 1].end) continue;
    kept.push(r);
  }

  // The same new statement given for several declarations (e.g. `let a;` and `let b;` merged into
  // `let a, b;`) is written once.
  const seen = new Set();
  for (const r of kept) {
    r.codes = r.codes.filter((c) => !seen.has(c.trim()) && seen.add(c.trim()));
  }
  // A declaration the new code declares again replaces the untouched original one.
  const redeclared = new Set([added, ...extra, ...kept.flatMap((r) => r.codes)].flatMap(declaredNames));
  for (const node of body) {
    if (kept.some((r) => node.start >= r.start && node.end <= r.end)) continue;
    const names = nodeNames(node);
    if (names.length && names.every((n) => redeclared.has(n))) kept.push({ start: node.start, end: node.end, codes: [] });
  }

  const first = body.find((n) => n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration');
  const insertAt = first ? (first.leadingComments?.[0]?.start ?? first.start) : base.length;
  const insertion = [added, ...extra].map((s) => (s || '').trim()).filter(Boolean).join('\n\n');

  const ops = kept.map((r) => ({ start: r.start, end: r.end, text: r.codes.join('\n\n').trim() }));
  if (insertion) ops.push({ start: insertAt, end: insertAt, text: `${insertion}\n\n`, insert: true });
  // Apply from the end so earlier offsets stay valid; at the same offset the replacement is applied
  // first, so the insertion lands before it.
  ops.sort((a, b) => b.start - a.start || (a.insert ? 1 : -1));

  let out = base;
  for (const op of ops) out = out.slice(0, op.start) + op.text + out.slice(op.end);
  return out;
}

function nodeNames(node) {
  if ((node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') && node.id) return [node.id.name];
  if (node.type === 'VariableDeclaration') return node.declarations.flatMap((d) => patternNames(d.id));
  return [];
}

// Top-level names a snippet declares (a class method snippet, which does not parse alone, declares none).
function declaredNames(code) {
  if (!code?.trim()) return [];
  try {
    return parse(code, { sourceType: 'script', allowReturnOutsideFunction: true }).program.body.flatMap(nodeNames);
  } catch {
    return [];
  }
}

function patternNames(p) {
  if (!p) return [];
  if (p.type === 'Identifier') return [p.name];
  if (p.type === 'ObjectPattern') return p.properties.flatMap((q) => patternNames(q.type === 'RestElement' ? q.argument : q.value));
  if (p.type === 'ArrayPattern') return p.elements.flatMap((e) => patternNames(e));
  if (p.type === 'AssignmentPattern') return patternNames(p.left);
  if (p.type === 'RestElement') return patternNames(p.argument);
  return [];
}
