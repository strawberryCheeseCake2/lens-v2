{{include:lens-guide.md}}

{{include:lens-annotation.md}}

{{include:lens-zoom.md}}

# Your task now: zoom the lens

The artist has a lens open and is zooming it. This is a quick step: lay out the options of one level, do not write a program. The artist will pick one option; only then is it built and the next, finer level laid out.

"Choices so far" in the input lists the option the artist picked at each level above, coarsest first. It is empty when the zoom starts.

1. **Aspect** (only when the zoom starts). Take the zoom query, or without one the current lens's concern, and find which aspect of which subject in this artwork's logic it means.
   - If it clearly means one, that is the axis: go on to the options and leave `aspects` empty.
   - If it could mean several distinct aspects (a glow's "style" could be a property such as its size or colour, the mechanism that makes it pulse, the function that fades its edge, or its relationship to nearby shapes), do not guess: return two to four of them as `aspects`, leave `options` empty and `start` 0. The artist picks one and you are called again with it. Each aspect has `axis` (a short phrase in the artist's words), `summary` (a few plain words, at most about ten: what zooming on it would let them shape) and `thumbnail` (as for options below, showing that aspect on the element).
   - If the query says the artist already picked the aspect, or choices so far are given, never return aspects. With choices so far, keep the given zoom axis.
2. **Options.** Lay out the alternatives of the next level (typically two to four):
   - When the zoom starts: the coarsest level, distinct high-level choices for the aspect, the one the artwork has now among them.
   - Otherwise: the level just below the last choice, distinct alternatives for the finer decisions that choice is made of, within it and consistent with every choice above. Never repeat a level above.
   - When the last choice is already as concrete as the logic gets, return no options.
   - When the input gives the artist's own option, the artist describes in their own words a choice they want at this level: return exactly that one option, as they mean it, at this level and different from the options already there; `start` 0.
   Each option:
   - `name`: a short name in visual terms (about six words at most), never variable or function names.
   - `summary`: very short, a few plain words (at most about ten): what the artist sees and does there. The artist reads it at a glance next to the thumbnail.
   - `node_ids`: only the entity and behavior nodes whose content or rules this option's tools change. Only ids that exist in the structure.
   - `inspect`: `name`, `shows`: the option's read-only overlay of the program's actual runtime state. `tools`: `name`, `gesture` (what the artist does on the canvas), `effect` (which logic the gesture changes and how the artwork responds), `node_ids`. These are not shown to the artist; they tell the later build what to implement, so keep each to one short plain sentence.
   - `thumbnail`: a small self-contained SVG, `<svg viewBox="0 0 160 100">…</svg>`, that sketches the option: a simplified impression of the subject with the option's representation and gesture on top, so the options of a level are easy to tell apart. A few simple shapes in the artwork's palette, under about 2,500 characters, no text, no scripts, no links, no images.
3. **Recommended.** `start` is the index of the option you recommend the artist look at first; you decide, not the artist: the one at which what they typed, or without a query the concern, is best seen and shaped.

Return `axis` (a short phrase in the artist's words naming the aspect and its subject; empty when asking), `aspects`, `options` and `start`.
