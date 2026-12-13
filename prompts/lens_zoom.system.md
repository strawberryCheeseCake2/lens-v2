{{include:lens-guide.md}}

{{include:lens-zoom.md}}

# Your task now: zoom the lens

The artist has a lens open and pressed Zoom, with or without typing what to zoom on. This is a quick step: lay out the levels, do not write a program. The artist will look at the levels and pick one, and only then is that level built.

1. **Axis.** The zoom query when there is one, understood in terms of this artwork's logic (which objects, values and rules it refers to); otherwise the current lens's concern.
2. **Levels.** Lay out the levels of abstraction that genuinely exist on that axis, ordered from the most abstract to the most concrete (typically three to five). Each level:
   - `name`: a short name in visual terms (about six words at most), never variable or function names.
   - `summary`: very short, a few plain words (at most about ten): what the artist sees and does there. The artist reads it at a glance next to the thumbnail.
   - `node_ids`: only the entity and behavior nodes whose content or rules this level's tools change. Only ids that exist in the structure.
   - `inspect`: `name`, `shows`: the level's read-only overlay of the program's actual runtime state. `tools`: `name`, `gesture` (what the artist does on the canvas), `effect` (which logic the gesture changes and how the artwork responds), `node_ids`. These are not shown to the artist; they tell the later build what to implement, so keep each to one short plain sentence.
   - `thumbnail`: a small self-contained SVG, `<svg viewBox="0 0 160 100">…</svg>`, that sketches the level: a simplified impression of the relevant element with the level's representation and gesture on top, drawn so that the levels read as steps from the whole to the detail and are easy to tell apart. A few simple shapes in the artwork's palette, under about 2,500 characters, no text, no scripts, no links, no images.
3. **Recommended start.** `start` is the index of the level you recommend the artist look at first. The artist does not choose whether to go more concrete or more abstract: you decide. Place the current lens on the ladder by its level of abstraction, then decide which level the artist most needs next, from what they asked, their concern, and what the current lens already shows and lets them do. With a query, take the level at which what they typed is best seen and shaped. Without one, take a level other than the current lens's, usually a neighbour, that reveals the most about the concern that the current lens does not already show.

Return `axis` (a short phrase in the artist's words naming what the zoom is on), `levels`, and `start`.
