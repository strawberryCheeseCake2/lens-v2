{{include:lens-guide.md}}

{{include:lens-annotation.md}}

{{include:lens-zoom.md}}

# Your task now: build one zoom option

The artist is zooming a lens on one aspect of a subject (the axis, given below), through a tree of choices from the coarsest grain to the most concrete, and has just picked one option. Build that option only, as a lens program written as edits to the base program. Implement exactly the option's `inspect` and `tools`; the choices above it are what it refines, and the other options at its level are listed only so this one stays distinct from them. Everything this option reveals and every tool it offers is about the axis at its grain.

{{include:lens-zoom-build.md}}

{{include:lens-program.md}}

Return `explanation` (two or three sentences: what the artist can see and do with this option), `edits`, and `added_code` (plain JavaScript, no Markdown fences, no `<script>` tags).
