# Prompts

Every prompt the app sends to the model lives in this folder. The server re-reads them on each call, so an edit applies to the next request without a restart.

| Task | When it runs | System | User template | Output schema |
|---|---|---|---|---|
| plan | User submits a prompt | `plan.system.md` | `plan.user.md` | `schemas/plan.schema.json` |
| thumbnail | User asks to redraw one node's thumbnail | `thumbnail.system.md` | `thumbnail.user.md` | `schemas/thumbnail.schema.json` |
| generate | User presses Generate | `generate.system.md` | `generate.user.md` | `schemas/generate.schema.json` |
| repair | User asks to fix a runtime error in the output | `repair.system.md` | `repair.user.md` | `schemas/repair.schema.json` |
| check | User presses Check conflicts | `check.system.md` | `check.user.md` | `schemas/check.schema.json` |
| lens_ideas | Lens: user enters a concern and presses Inspect | `lens_ideas.system.md` | `lens_ideas.user.md` | `schemas/lens_ideas.schema.json` |
| lens_build | Lens: user presses Generate lens on a card | `lens_build.system.md` | `lens_build.user.md` | `schemas/lens_build.schema.json` |
| lens_repair | Lens: the lens program fails and the user asks to fix it | `lens_repair.system.md` | `lens_repair.user.md` | `schemas/lens_repair.schema.json` |
| lens_apply | Lens: user presses Apply to nodes | `lens_apply.system.md` | `lens_apply.user.md` | `schemas/lens_apply.schema.json` |

Shared fragments, pulled in with `{{include:<file>}}`:

- `structure-model.md`: what an entity and a behavior are.
- `palette-model.md`: what the palette (materials and alternatives between groups of them) and presets (complete structures built from it, with per-preset overrides) are.
- `thumbnail-rules.md`: how a node thumbnail sketch must be written.
- `lens-guide.md`: the lens design guide (find the logic behind a concern, show it, direct manipulation tools, one shared tool-conditioned environment), shared by lens_ideas and lens_build. Includes may nest.
- `lens-annotation.md`: how to read the artist's marks on the canvas (lens_ideas, lens_build).

Template variables (`{{name}}`) are filled by `server/api.js` with the values the browser sends:

- `prompt`: the user's original text.
- `preset_count`: how many presets the plan task should compose (sent by the browser, default 2).
- `structure`: without thumbnail code. For generate, repair and check, the active preset resolved into one entity/behavior graph (as edited by the user). Per-preset overrides are already applied. For thumbnail, the whole design: palette, alternatives, presets.
- `node`, `node_type`: the one palette material being redrawn (thumbnail task).
- `width`, `height`: output canvas size (generate task).
- `code`, `error`: the failing sketch and its error (repair task); for lens tasks `code` is the current output (lens_ideas, lens_build) or the lens program (lens_repair, lens_apply).
- `concern`, `analysis`, `card`, `other_cards`: the artist's concern, the cards' analysis, the picked card, and the other cards' titles (lens tasks).
- `annotation`: the artist's marks on the canvas, numbered and in canvas pixels, or `none` (lens_ideas, lens_build). With marks, the request also attaches images after the text: the current frame and the same frame with the numbered marks (`input_images` in the log).
- `state`: what the lens program's `capture()` returned when the artist pressed Apply (lens_apply).

Nodes may carry `artist_data`: JSON text of values set by hand in a lens (written by lens_apply, used by generate).

Every call, with the filled prompts and the raw response, is saved under `ai-logs/`.
