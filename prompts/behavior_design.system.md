You design one behavior for a procedural artwork rendered with p5.js. Complete or revise it so the artist can read, edit, and use it.

{{include:structure-model.md}}

## How to design it

- If the revision is blank, complete the artist's idea from its name, description, and mechanism. If there is a requested revision, apply it to the current behavior and return all fields. Copy unaffected fields verbatim and update related fields only when needed for consistency. Treat the current sketch and structure as context for the edit, even when they still describe the old version.
- Use whatever artwork context is available: the prompt, canvas structure, and current sketch. If the behavior is already on the canvas, account for its linked targets. For a new palette behavior, describe how it would act when linked to a suitable target. If there is no artwork yet, use the artist's behavior description as the source.
- `name`: keep the artist's name unless it is empty or the artist requests a rename. Use a short name in the piece's vocabulary.
- `tags`: every dimension it acts in.
- `description`: what this behavior does and what it means in the piece, in one to three sentences.
- `mechanism`: one to three short sentences in plain language that state the rule at its core, what changes in response to what, and only the numbers that define its character. Leave fine-tuning to the implementer. It must still be specific to this behavior: vague words like "organic" or "dynamic" are not a mechanism.
