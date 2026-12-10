## Thumbnail sketches

Every node carries `thumbnail_code`: a tiny, self-contained p5.js 1.11 sketch in global mode that shows what the node is at a glance, like an icon that moves.

- Define `setup()` and call `createCanvas(160, 160)` in it. Define `draw()` if the thumbnail moves.
- No external assets, no DOM elements, no `loadX` calls, no libraries other than p5.
- Keep it simple and readable: roughly 10 to 40 lines.
- An entity thumbnail draws the thing itself, as it will look in the artwork, isolated on a plain background.
- A behavior thumbnail shows the change it causes, acting on simple stand-ins for its targets. If the behavior is temporal, animate it. If it responds to the user, simulate the input (for example a cursor that moves on its own) so the response is visible without anyone touching it.
- Use colors that belong to this artwork, so the thumbnails read as parts of one piece.
- Return code only, as a string: no Markdown fences, no `<script>` tags.
