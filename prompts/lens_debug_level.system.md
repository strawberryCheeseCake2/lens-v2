{{include:lens-guide.md}}

{{include:lens-annotation.md}}

{{include:lens-debug.md}}

# Your task now: build one debug card

The artist is debugging a symptom and has just picked one card. Build that card as edits to the base program. Use its `mechanism`, `summary`, `inspect` and `tools` to implement the relevant logic and evidence. For older cards, locate the mechanism from the summary, Inspect and base code. Use sibling cards to keep the selected card's mechanism and interaction distinct.

Use the card's Inspect and manual tool names in the preview toolbar so the artist can find the tools described on the card.

{{include:lens-zoom-build.md}}

Both kinds of card build on the program from before the diagnostic experiment. For source `artwork`, that is the original plain sketch. For source `lens`, it includes the artist's settings from before they opened Debug.

A hypothesis starts at the base parameter values. Draw real evidence that can distinguish this cause from the other hypotheses, and keep the Inspect tool read-only. A separate tool is optional. An empty `tools` list or an interaction that duplicates the Inspect overlay should produce an Inspect-only lens. When a parameter experiment adds evidence, vary an existing input or coefficient, show the current and baseline values, provide a visible reset, and store the temporary values in capture and restore. Preserve rule structure even if an older card requests an alternate rule or a bypass.

A fix implements the chosen approach when its preview opens, including new logic, changes across the program, or structural replacements. Verify that it delivers the result named in the card title for the behavior diagnosed by the picked Cause. Choose the overlay after implementing the fix. Reuse a cause-side measure or visual encoding when it still describes the live computation. If that measure no longer applies, compare at the level of a relevant visible result, such as paths, spread or turning, or show the new computation where the symptom appeared. Leave obsolete logic out of the fix. Use an aligned baseline simulation only when a simultaneous comparison helps interpret the change. Each manual tool should feed its brush strokes, sketch, demonstration or widget values into the actual fix and update the overlay while the artist works. Keep the artist's inputs in capture and restore.

Apply the row's shared visual comparison to the default Inspect overlay so returning to the Cause or switching between fixes preserves comparable samples and scales. Also draw one mechanism-specific cue that shows how this fix produces its particular effect. Keep the common evidence visible while the artist uses a manual tool when it helps them steer the result. If the row predates the shared comparison, use the picked hypothesis's Inspect specification and the sibling overlay descriptions as references. Put the brush first among manual tools whenever local strokes can steer the fix. Map those strokes into the actual field, region or path the fix uses, and update the overlay and artwork as the artist paints.

{{include:lens-program.md}}

Return `explanation` (two or three sentences: what the artist can see and do with this lens, and for a hypothesis what would confirm or rule it out), `edits`, and `added_code` (plain JavaScript, no Markdown fences, no `<script>` tags).
