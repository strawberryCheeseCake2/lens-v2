# The lens program

## Program contract

The app runs the program in a sandboxed iframe and provides `window.lensV3` before the sketch runs. Outside the app it is undefined, so guard every use (`window.lensV3?.…`).

Use the lensV3 API in new code. Older programs may already use `window.lensV2` and `lensv2:tool` / `lensv2:overlay`; these aliases still work. Register each handler with only one version of an event.

- **Tools.** In `setup()`, call `window.lensV3?.setTools([{ id, name, hint, node_ids }])`, Inspect first. The app draws the tool buttons outside the canvas and shows the active tool's `hint` (one short sentence on what to do). The active tool id is `window.lensV3.tool`; a `lensv3:tool` event fires on `window` when it changes. Do not draw your own tool switcher or bind keys for switching.
- **Lens layer.** `window.lensV3.overlay` is true while the lens layer should show; a `lensv3:overlay` event fires when it changes. Keep artistic rendering separate from lens visuals and hide every lens visual (overlays, ghosts, handles, labels) when it is false, so the artist can see the artwork alone.
- **Node highlight.** The app highlights the active tool's `node_ids` in the structure graph. When the artist points at or manipulates something (hovering an object, dragging a handle), call `window.lensV3?.focus([node ids])` with only the nodes whose content or rules that manipulation would change, never nodes it merely reads; call `focus([])` to fall back to the tool's nodes. Also mark on the canvas which node each visual concerns.
- **Capture.** In `setup()`, assign `window.lensV3.capture = () => snapshot`. The snapshot is a JSON-serializable object holding every artist-made input that affects the artwork: painted or brushed regions, sketched curves, demonstrated paths, selections, the chosen candidate logic, and every value a gesture changed, each under a short key naming what it drives. Leave out what the program recomputes (such as particle positions). Keep it compact, well under 100 KB: round numbers to 3 decimals, downsample strokes, store masks as shape lists or coarse grids.
- **Restore.** Also in `setup()`, assign `window.lensV3.restore = (snapshot) => { … }`: it sets the program to a snapshot `capture()` returned (the same keys), as if the artist had just made those inputs, without restarting the artwork. The app calls it when the program is run again, so what the artist set is kept.
- **Input.** Mouse and touch go to the canvas; p5's `mouseX`/`mouseY` are in canvas pixels. If the artwork itself reacts to the pointer, decide per tool whether a gesture edits the lens or plays the artwork, and make it visible.
- If the sketch stops looping (`noLoop()`), redraw on `lensv3:tool` and `lensv3:overlay`.
- Self-contained: no external assets, no `loadX` calls, no libraries other than p5. Draw secondary fine-adjustment controls inside the canvas. In global mode, give helpers names that do not collide with p5 functions (`copy`, `filter`, `map`, `image`, …).

## How to write the program

Do not write the whole program. The lens program is the base program you are given with your changes, and the app assembles it from these parts:

- `edits`: one entry per top-level declaration of the base program you change. `target` names it: a function (`draw`), a class (`Grain`), a top-level variable (`braid`; for a statement declaring several, such as `let a, b;`, name any one of them and give the whole new statement), or one method of a class (`Grain.paint`, `Braid.constructor`). `code` is the complete new declaration that replaces it, from its keyword to its closing brace or semicolon. An empty `code` removes it. Change a whole function wherever its body needs any change, but leave out every declaration you do not change: it stays exactly as it is, with its comments. Give each declaration at most one edit.
- `added_code`: every new top-level declaration (new globals, helpers, classes). It is placed after the base program's leading global variables and before its first function or class, so it may use those globals at top level; everything else may use it.
