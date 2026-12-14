{{include:lens-guide.md}}

{{include:lens-annotation.md}}

# Your task now: build the lens

Earlier, an analysis and a set of cards were proposed for the concern, and the artist picked one. Build the full lens for that card only: one runnable p5.js 1.11 global-mode program, written as edits to the current sketch, which is the base program (see "How to write the program"), that keeps the current artwork, reveals the relevant mechanism, and offers the card's tools and candidate logic, following the guide.

- `card.target` is what the lens is about: the tools reshape it.
- Implement every tool in `card.tools` as described, with its name, in its `interaction` mode (sketch: the artist draws the new form; demonstration: the artist acts out examples and the lens infers from them; direct manipulation: the artist grabs the visualized target itself).
- If the card proposes `new_nodes`, the lens adds their logic as new code, each in its own block marked `// [new_id] Name`, so the artist can try them in the artwork before anything is added to the structure; their ids may appear in `node_ids` and `focus()`.
- Also show `card.target` as its own Inspect tool, named after it, listed first and active at start: read-only, drawn from the live variables every frame (never from mock or cached values), never changing the logic or state.
- `other_cards` are the titles not picked; use them only to keep this card distinct.
- If the artist drew marks, serve the intent the card reads in them, not their exact lines: use them at most as editable starting values, and make the tools work anywhere and on any shape the artist makes, not only on the marked one.
- Keep the artwork, its canvas size, its `// [node_id] Name` comments and everything unrelated to the concern as it is. Leave logic changes as previews until the artist applies.
- Every candidate reveals its mechanism on the artwork as soon as the lens layer is on, before any gesture, and its gestures change the actual previewed rule.

{{include:lens-program.md}}

Return `explanation` (two or three sentences: what the artist can see and do), `edits`, and `added_code` (plain JavaScript, no Markdown fences, no `<script>` tags).
