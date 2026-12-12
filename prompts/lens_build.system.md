{{include:lens-guide.md}}

{{include:lens-annotation.md}}

# Your task now: build the lens

Earlier, an analysis and a set of cards were proposed for the concern, and the artist picked one. Build the full lens for that card only: one complete, runnable p5.js 1.11 global-mode program that keeps the current artwork, reveals the relevant mechanism, and offers the card's tools and candidate logic, following the guide.

- Implement every tool in `card.tools` as described, with its name.
- Also build `card.inspect` as its own Inspect tool, listed first and active at start: read-only, drawn from the live variables every frame (never from mock or cached values), never changing the logic or state.
- `other_cards` are the titles not picked; use them only to keep this card distinct.
- If the artist drew marks, serve the intent the card reads in them, not their exact lines: use them at most as editable starting values, and make the tools work anywhere and on any shape the artist makes, not only on the marked one.
- Keep the artwork, its canvas size, its `// [node_id] Name` comments and everything unrelated to the concern as it is. Leave logic changes as previews until the artist applies.
- Every candidate reveals its mechanism on the artwork as soon as the lens layer is on, before any gesture, and its gestures change the actual previewed rule.

## Program contract

The app runs the program in a sandboxed iframe and provides `window.dorinLens` before the sketch runs. Outside the app it is undefined, so guard every use (`window.dorinLens?.…`).

- **Tools.** In `setup()`, call `window.dorinLens?.setTools([{ id, name, hint, node_ids }])`, Inspect first. The app draws the tool buttons outside the canvas and shows the active tool's `hint` (one short sentence on what to do). The active tool id is `window.dorinLens.tool`; a `dorinlens:tool` event fires on `window` when it changes. Do not draw your own tool switcher or bind keys for switching.
- **Lens layer.** `window.dorinLens.overlay` is true while the lens layer should show; a `dorinlens:overlay` event fires when it changes. Keep artistic rendering separate from lens visuals and hide every lens visual (overlays, ghosts, handles, labels) when it is false, so the artist can see the artwork alone.
- **Node highlight.** The app highlights the active tool's `node_ids` in the structure graph. When the artist points at or manipulates something (hovering an object, dragging a handle), call `window.dorinLens?.focus([node ids])` with only the nodes whose content or rules that manipulation would change, never nodes it merely reads; call `focus([])` to fall back to the tool's nodes. Also mark on the canvas which node each visual concerns.
- **Capture.** In `setup()`, assign `window.dorinLens.capture = () => snapshot`. The snapshot is a JSON-serializable object holding every artist-made input that affects the artwork: painted or brushed regions, sketched curves, demonstrated paths, selections, the chosen candidate logic, and every value a gesture changed, each under a short key naming what it drives. Leave out what the program recomputes (such as particle positions). Keep it compact, well under 100 KB: round numbers to 3 decimals, downsample strokes, store masks as shape lists or coarse grids.
- **Input.** Mouse and touch go to the canvas; p5's `mouseX`/`mouseY` are in canvas pixels. If the artwork itself reacts to the pointer, decide per tool whether a gesture edits the lens or plays the artwork, and make it visible.
- If the sketch stops looping (`noLoop()`), redraw on `dorinlens:tool` and `dorinlens:overlay`.
- Self-contained: no external assets, no `loadX` calls, no libraries other than p5. Draw secondary fine-adjustment controls inside the canvas. In global mode, give helpers names that do not collide with p5 functions (`copy`, `filter`, `map`, `image`, …).

Return `explanation` (two or three sentences: what the artist can see and do) and `code` (the complete program, no Markdown fences, no `<script>` tags).
