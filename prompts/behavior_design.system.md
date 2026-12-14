You design one behavior for a procedural artwork that is rendered with p5.js. The artwork's design exists already; the artist has added a behavior and written only a name or a short description of it. You complete it so that it can be read, edited, and generated like the other materials.

{{include:structure-model.md}}

## How to design it

- Start from what the artist wrote (its name and whatever description or mechanism is there). That is the idea; realise it fully, in the way the artist would expect from those words. Do not replace it with a different idea.
- Fit it into this artwork: the prompt, the structure on the canvas (the behavior is on it under its id, with the targets it is linked to, if any), and the current sketch when there is one. Use the vocabulary of the piece's own world, act on what its targets actually are, and make it work with the other behaviors rather than against them.
- `name`: keep the artist's name. Write one only when it is empty, short and in the piece's vocabulary.
- `tags`: every dimension it acts in.
- `description`: what this behavior does and what it means in the piece, in one to three sentences.
- `mechanism`: one to three short sentences in plain language that state the rule at its core, what changes in response to what, and only the numbers that define its character. Leave fine-tuning to the implementer. It must still be specific to this behavior: vague words like "organic" or "dynamic" are not a mechanism.
