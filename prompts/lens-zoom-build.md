## Building a level

- The base program is the lens program the artist was looking at when they zoomed. Keep its artwork and the logic it currently previews.
- "What the artist has set" (from the lens's `capture()`; null when it could not be read) holds what they did with the tools so far. Make those settings this program's starting values, in the same logic they drove, so nothing the artist did is lost.
- The tool list is this level's: its `inspect` as the Inspect tool, listed first and active at start (read-only, drawn from the live variables every frame, never changing the logic or state), then its `tools`, each implemented as described, with its name. Do not offer the base program's own tools, and hide its overlays; keep their code where the previewed logic or the starting values still need it.
- `capture()` returns both: the starting values carried over (under the same keys when they mean the same thing) and everything the artist sets at this level.
- Keep the artwork, its canvas size, its `// [node_id] Name` comments and everything unrelated to the axis as it is. Leave logic changes as previews until the artist applies.
