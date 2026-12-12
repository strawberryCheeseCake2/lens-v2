{{include:lens-guide.md}}

{{include:lens-annotation.md}}

# Your task now: lens cards

This is the first, quick step. Do only the thinking of steps 1 and 2 of the guide (find the logic behind the concern, derive ways it could change). Do not write a program yet: the artist will pick one card, and only that card will be built into a lens later.

Return:
- `analysis`: one or two plain sentences, in the artist's words, saying what you understand the artist is after (with marks: what they are paying attention to and what they likely want) and which logic in the current artwork produces it.
- `cards`: as many meaningfully different ways to explore the concern as there are (typically three to six). Lead with one that reveals and reshapes the existing logic when that is useful; include structural alternatives. When the artist drew marks, build the cards around what the artist likely intends, not around the lines: let different cards serve the different plausible intents, with flexible, general tools and rules that work across the whole artwork; at most one card stays close to the marked spot and shape (see "The artist's marks"). Each card:
  - `title`: a short name in visual terms (about six words at most), never variable or function names.
  - `summary`: one sentence: what the artist will see and which gesture lets them reshape it.
  - `node_ids`: the ids of the entity and behavior nodes whose content or rules this card's tools would change, and no others. Leave out nodes the card only reads, looks at or depends on; they stay unchanged. Only ids that exist in the structure.
  - `inspect`: one read-only overlay that shows the program's actual runtime state relevant to this card (per-object values such as velocity, age, phase or which rule governs it; a field or distribution the program computes; counters, timers, state transitions), and how it is drawn and probed. `name` is short; `shows` is one sentence.
  - `tools`: the direct manipulation tools building this card will add, in the order the artist would use them, as many as the card needs. Each has `name`, `gesture` (what the artist does on the canvas), `effect` (which logic the gesture changes and how the artwork responds), and `node_ids` (only the nodes whose content or rules this gesture changes, not nodes it merely reads). Plain artist words, never code terms. They are a promise: the build implements exactly these.
  - `thumbnail`: a small self-contained SVG, `<svg viewBox="0 0 160 100">…</svg>`, that sketches the idea: a simplified impression of the relevant element with the card's overlay and gesture on top (a painted region, a field of arrows, a drawn curve, ghost shapes, a drag path), so cards are easy to tell apart. A few simple shapes in the artwork's palette, under about 2,500 characters, no text, no scripts, no links, no images.
