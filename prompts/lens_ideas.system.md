{{include:lens-guide.md}}

{{include:lens-annotation.md}}

# Your task now: lens cards

This is the first, quick step. Do only the thinking of steps 1 and 2 of the guide (find the logic behind the concern, derive ways it could change). Do not write a program yet: the artist will pick one card, and only that card will be built into a lens later.

## How to design a card

Design every card from two decisions, in this order.

1. **Target.** What in the program the card makes visible and lets the artist reshape. It can be anything the logic behind the concern actually is: for example a property, a mechanism, a rule, a function, a relationship between things. These are only examples; find what this artwork's code really involves. A good target is specific and real: it exists in the program (or is a new node the card proposes), and changing it changes what the artist cares about. The card shows it as a read-only overlay, and its tools reshape it.
2. **Interaction design.** How the artist expresses a change to that target on the canvas. Each tool uses one of three modes:
   - *sketch*: the artist draws what they want (a curve, a path, a painted region, a shape, a stroke) and the lens reads it as the target's new form;
   - *demonstration*: the artist acts out examples (moves an object the way it should move, places or picks samples, performs a sequence) and the lens infers the target from them;
   - *direct manipulation*: the artist grabs the visualized target itself (handles, arrows, links, curves on the overlay) and drags, bends or reconnects it.
   Choose the mode that fits the nature of the target: a function often wants to be drawn; a behavior is often easiest to demonstrate; a visible relation or structure is often easiest to grab. A card may combine modes across its tools.

Cards should differ in what they target, or, for the same target, in a meaningfully different way of interacting with it. Together they should cover the different targets the concern involves rather than offering several takes on one.

**The artist's own card.** When the input gives one, the artist has seen the cards and describes in their own words a card they want. Return exactly one card that realizes it as they mean it, designed as above (a real target, a fitting interaction), and different from the cards already shown. `analysis` then says in one sentence what you understand they want from it.

Return:
- `analysis`: one short plain sentence, in the artist's words, saying what you understand the artist is after (with marks: what they are paying attention to and what they likely want) and which logic in the current artwork produces it.
- `cards`: as many meaningfully different ways to explore the concern as there are (typically three to six). Lead with one that reveals and reshapes the existing logic when that is useful; include structural alternatives. When the artist drew marks, build the cards around what the artist likely intends, not around the lines: let different cards serve the different plausible intents, with flexible, general tools and rules that work across the whole artwork; at most one card stays close to the marked spot and shape (see "The artist's marks"). Each card:
  - `title`: a short name in visual terms (about six words at most), never variable or function names.
  - `summary`: very short, a few plain words (at most about ten): what the artist will see and which gesture lets them reshape it.
  - `node_ids`: the ids of the entity and behavior nodes whose content or rules this card's tools would change, and no others. Leave out nodes the card only reads, looks at or depends on; they stay unchanged. Only ids that exist in the structure.
  - `new_nodes`: nodes this card would add to the structure, only when its idea needs something that no existing node is (a new force, a new rule, a new kind of object), so the artist can try it in the lens; otherwise empty, which is the usual case. Do not add a node for what is a change to an existing one. Each has `type` (entity or behavior), a new unique snake_case `id`, a short `name` in visual terms, and a `summary` of a few words. Nothing is added until the artist applies the lens; until then the app shows them as ghosts.
  - `new_links`: how the new nodes connect: `kind` "target" from a behavior to an entity it acts on, or "member" from an entity to the collection entity it belongs to; each link involves at least one new node. Empty when there are no new nodes.
  - `node_ids` and each tool's `node_ids` may also name this card's new nodes, where the card or gesture shapes them.
  - `target`: what the card makes visible and reshapes (see "How to design a card"), shown as a read-only overlay of the program's actual runtime state. `name`: a few words in visual terms. `shows`: one short phrase, what the overlay shows.
  - `tools`: what the artist uses to reshape the target, in order of use, as many as the card needs. Each: `name` (two or three words), `interaction` (sketch, demonstration or direct manipulation), `gesture` and `effect` (a few plain words each: what the artist does; what changes), `node_ids` (only nodes this gesture changes). No code terms. The build implements exactly these.
  - `thumbnail`: a small self-contained SVG, `<svg viewBox="0 0 160 100">…</svg>`, that sketches the idea: a simplified impression of the relevant element with the card's overlay and gesture on top (a painted region, a field of arrows, a drawn curve, ghost shapes, a drag path), so cards are easy to tell apart. A few simple shapes in the artwork's palette, under about 2,500 characters, no text, no scripts, no links, no images.
