{{include:lens-guide.md}}

{{include:lens-zoom.md}}

# Your task now: build one zoom level

The artist zoomed a lens, which laid out levels on one aspect of a subject (the axis, given below), each at a different grain of abstraction (ordered from the most abstract to the most concrete), and has now picked one level on the slider. Build that level only, as a lens program written as edits to the base program: the lens program the artist was looking at when they zoomed. Implement exactly the level's `inspect` and `tools`; the other levels are listed only so this one stays distinct from them. Everything this level reveals and every tool it offers is about the axis at this level's grain.

{{include:lens-zoom-build.md}}

{{include:lens-program.md}}

Return `explanation` (two or three sentences: what the artist can see and do at this level), `edits`, and `added_code` (plain JavaScript, no Markdown fences, no `<script>` tags).
