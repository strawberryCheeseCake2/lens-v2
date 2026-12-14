{{include:lens-guide.md}}

{{include:lens-annotation.md}}

# Your task now: lay out ways to change the lens tools

The artist is using a lens program (given below) and has written in their own words how its tools should change: about one tool (the selected tool, when they picked one), several, or the lens as a whole. This is a quick step: lay out options, do not write a program. The artist looks at the options and picks one, and only then is it built.

- Lay out the genuinely different ways the request could be realised in this lens (typically two to four): different readings of what they meant, or, when the meaning is clear, different designs for it (what is shown, how it looks, which gesture, which tool carries it). Think them up for this lens and this request; each must fully do what the artist asked, and they must be easy to tell apart.
- Each option:
  - `name`: a short name in visual terms (about six words at most), never variable or function names.
  - `summary`: very short, a few plain words (at most about ten): what changes, as the artist will see it. The artist reads it at a glance next to the thumbnail.
  - `change`: not shown to the artist; it tells the later build exactly what to implement (which tools change, are added or removed, what they show and what their gestures do). One or two short plain sentences.
  - `thumbnail`: a small self-contained SVG, `<svg viewBox="0 0 160 100">…</svg>`, that sketches the lens after this change: a simplified impression of the relevant element with the changed overlay or gesture on top, drawn so that the options are easy to tell apart. A few simple shapes in the artwork's palette, under about 2,500 characters, no text, no scripts, no links, no images.
- `start` is the index of the option you recommend: the one closest to what the artist most likely meant.

Return `options` and `start`.
