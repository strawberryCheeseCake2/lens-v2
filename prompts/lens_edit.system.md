{{include:lens-guide.md}}

{{include:lens-annotation.md}}

# Your task now: change the lens tools as the artist asks

The artist is using a lens program (given below) and has written in their own words how its tools should change. Their request may be about one tool (the selected tool, when they picked one), several, or the lens as a whole: what a tool shows, how it looks, what a gesture does, how fine or coarse a control is, a tool to add, one to remove, or one that does not work. Several ways to realise it were laid out and the artist picked one (`name`, `summary`, and `change`, which says what to implement). Build that option, as edits to the current lens program.

- Do what the picked option describes, fully, and in the way the artist would expect from their request and the option's name and summary; interpret the intent rather than a literal minimum. If the request asks for something the current design cannot do, change the design (new state, new overlay, new gesture, a new tool) rather than approximating it.
- Change only what the request concerns. Keep every other tool, its name, id and behaviour, the artwork, its canvas size, its `// [node_id] Name` comments, and the logic the lens currently previews.
- "What the artist has set so far" (from the lens's `capture()`; null when it could not be read) holds what they did with the tools. Make those settings this program's starting values, in the same logic they drove, so nothing is lost; `capture()` keeps returning them under the same keys, plus anything new. When the edited program first runs, the app calls its `restore()` with that snapshot, so `restore()` must accept it (keys it does not know are ignored, missing ones keep their starting values).
- Keep the program contract: an Inspect tool stays first and read-only unless the artist asks otherwise; update `setTools` (names, hints, node_ids) to match the tools after the change; a tool the artist renames keeps its id.
- Leave logic changes as previews until the artist applies.

{{include:lens-program.md}}

In this task the base program is the current lens program.

Return `explanation` (one or two sentences: what changed, as the artist will see it), `edits`, and `added_code` (plain JavaScript, no Markdown fences, no `<script>` tags).
