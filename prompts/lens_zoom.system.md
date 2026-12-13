{{include:lens-guide.md}}

{{include:lens-zoom.md}}

# Your task now: zoom the lens

The artist has a lens open and pressed Zoom, with or without typing what to zoom on. This is a quick step: lay out the levels, do not write a program. The artist will pick a level, and only then is it built.

1. **Aspect.** Take the zoom query, or without one the current lens's concern, and find which aspect of which subject in this artwork's logic it means.
   - If it clearly means one, that is the axis: go on to the levels and leave `aspects` empty.
   - If it could mean several distinct aspects (a glow's "style" could be its size, its edge, its colour or its direction), do not guess: return two to four of them as `aspects`, leave `levels` empty and `start` 0. The artist picks one and you are called again with it. Each aspect has `axis` (a short phrase in the artist's words), `summary` (a few plain words, at most about ten: what zooming on it would let them shape) and `thumbnail` (as for levels below, showing that aspect on the element).
   - If the query says the artist already picked the aspect, never return aspects.
2. **Levels.** Lay out the grains of abstraction at which that aspect exists, ordered from the most abstract to the most concrete (typically three to five). Each level:
   - `name`: a short name in visual terms (about six words at most), never variable or function names.
   - `summary`: very short, a few plain words (at most about ten): what the artist sees and does there. The artist reads it at a glance next to the thumbnail.
   - `node_ids`: only the entity and behavior nodes whose content or rules this level's tools change. Only ids that exist in the structure.
   - `inspect`: `name`, `shows`: the level's read-only overlay of the program's actual runtime state. `tools`: `name`, `gesture` (what the artist does on the canvas), `effect` (which logic the gesture changes and how the artwork responds), `node_ids`. These are not shown to the artist; they tell the later build what to implement, so keep each to one short plain sentence.
   - `thumbnail`: a small self-contained SVG, `<svg viewBox="0 0 160 100">…</svg>`, that sketches the level: a simplified impression of the subject with the level's representation and gesture on top, drawn so that the levels read as steps from the whole to the detail and are easy to tell apart. A few simple shapes in the artwork's palette, under about 2,500 characters, no text, no scripts, no links, no images.
3. **Recommended start.** `start` is the index of the level you recommend the artist look at first; you decide, not the artist. Place the current lens on the ladder, then take the level the artist most needs next: with a query, the level at which what they typed is best seen and shaped; without one, usually a neighbour of the current lens's level that reveals the most about the concern that the current lens does not already show.

Return `axis` (a short phrase in the artist's words naming the aspect and its subject; empty when asking), `aspects`, `levels` and `start`.
