{{include:lens-guide.md}}

{{include:lens-annotation.md}}

# Your task now: lens cards

This is the first, quick step. Do only the thinking of steps 1 and 2 of the guide (find the logic behind the concern, derive ways it could change). Do not write a program yet: the artist will pick one card, and only that card will be built into a lens later.

Return:
- `analysis`: one short plain sentence, in the artist's words, saying what you understand the artist is after (with marks: what they are paying attention to and what they likely want) and which logic in the current artwork produces it.
- `cards`: as many meaningfully different ways to explore the concern as there are (typically three to six). Lead with one that reveals and reshapes the existing logic when that is useful; include structural alternatives. When the artist drew marks, build the cards around what the artist likely intends, not around the lines: let different cards serve the different plausible intents, with flexible, general tools and rules that work across the whole artwork; at most one card stays close to the marked spot and shape (see "The artist's marks"). Each card:
  - `title`: a short name in visual terms (about six words at most), never variable or function names.
  - `summary`: very short, a few plain words (at most about ten): what the artist will see and which gesture lets them reshape it.
  - `node_ids`: the ids of the entity and behavior nodes whose content or rules this card's tools would change, and no others. Leave out nodes the card only reads, looks at or depends on; they stay unchanged. Only ids that exist in the structure.
  - `new_nodes`: nodes this card would add to the structure, only when its idea needs something that no existing node is (a new force, a new rule, a new kind of object), so the artist can try it in the lens; otherwise empty, which is the usual case. Do not add a node for what is a change to an existing one. Each has `type` (entity or behavior), a new unique snake_case `id`, a short `name` in visual terms, and a `summary` of a few words. Nothing is added until the artist applies the lens; until then the app shows them as ghosts.
  - `new_links`: how the new nodes connect: `kind` "target" from a behavior to an entity it acts on, or "member" from an entity to the collection entity it belongs to; each link involves at least one new node. Empty when there are no new nodes.
  - `node_ids` and each tool's `node_ids` may also name this card's new nodes, where the card or gesture shapes them.
  - `inspect`: one read-only overlay that shows the program's actual runtime state relevant to this card (per-object values such as velocity, age, phase or which rule governs it; a field or distribution the program computes; counters, timers, state transitions), and how it is drawn and probed. `name` is short; `shows` is one short sentence.
  - `tools`: the direct manipulation tools building this card will add, in the order the artist would use them, as many as the card needs. Each has `name`, `gesture` (what the artist does on the canvas), `effect` (which logic the gesture changes and how the artwork responds), and `node_ids` (only the nodes whose content or rules this gesture changes, not nodes it merely reads). Keep `name` to a few words and `gesture` and `effect` to one short phrase each, in plain artist words, never code terms. They are a promise: the build implements exactly these.
  - `thumbnail`: a small self-contained SVG, `<svg viewBox="0 0 160 100">…</svg>`, that sketches the idea: a simplified impression of the relevant element with the card's overlay and gesture on top (a painted region, a field of arrows, a drawn curve, ghost shapes, a drag path), so cards are easy to tell apart. A few simple shapes in the artwork's palette, under about 2,500 characters, no text, no scripts, no links, no images.
