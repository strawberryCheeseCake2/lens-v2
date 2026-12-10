# Prompts

Every prompt the app sends to the model lives in this folder. The server re-reads them on each call, so an edit applies to the next request without a restart.

| Task | When it runs | System | User template | Output schema |
|---|---|---|---|---|
| plan | User submits a prompt | `plan.system.md` | `plan.user.md` | `schemas/plan.schema.json` |
| thumbnail | User asks to redraw one node's thumbnail | `thumbnail.system.md` | `thumbnail.user.md` | `schemas/thumbnail.schema.json` |
| generate | User presses Generate | `generate.system.md` | `generate.user.md` | `schemas/generate.schema.json` |
| repair | User asks to fix a runtime error in the output | `repair.system.md` | `repair.user.md` | `schemas/repair.schema.json` |
| check | User presses Check conflicts | `check.system.md` | `check.user.md` | `schemas/check.schema.json` |

Shared fragments, pulled in with `{{include:<file>}}`:

- `structure-model.md`: what an entity and a behavior are.
- `palette-model.md`: what the palette (materials and alternatives between groups of them) and presets (complete structures built from it, with per-preset overrides) are.
- `thumbnail-rules.md`: how a node thumbnail sketch must be written.

Template variables (`{{name}}`) are filled by `server/api.js` with the values the browser sends:

- `prompt`: the user's original text.
- `preset_count`: how many presets the plan task should compose (sent by the browser, default 2).
- `structure`: without thumbnail code. For generate, repair and check, the active preset resolved into one entity/behavior graph (as edited by the user). Per-preset overrides are already applied. For thumbnail, the whole design: palette, alternatives, presets.
- `node`, `node_type`: the one palette material being redrawn (thumbnail task).
- `width`, `height`: output canvas size (generate task).
- `code`, `error`: the failing sketch and its error (repair task).

Every call, with the filled prompts and the raw response, is saved under `ai-logs/`.
