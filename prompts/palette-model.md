## Palette and presets

The design has two layers.

**Palette**: every material (entity or behavior) designed for this artwork, plus the alternatives between them. A material's content in the palette is its default; materials carry no links, because links belong to presets.

**Alternatives**: each alternative says that the materials in `replaces` can be replaced by the materials in `with`, and `description` says what that change does to the piece. Either side may hold any number of entities and behaviors, mixed: one material for one, several for one, an entity for a behavior, and so on. An alternative with an empty `replaces` is an addition: its `with` materials can be added to a preset without removing anything. `links` lists the links to make when the alternative is applied (`target`: behavior `from` acts on entity `to`; `member`: entity `from` belongs to collection `to`); they may point at materials outside the alternative and are made wherever both ends are in the preset. With empty `links`, the links of the replaced materials are carried over to the incoming materials of the same type.

**Preset**: one complete, coherent artwork structure built from the palette. It lists the entities it uses (with each collection's `members`) and the behaviors it uses (with each behavior's `targets`). Links in a preset only point at entities in that same preset. A preset only assembles materials: their content is always the palette's. The artist loads a preset onto the canvas as a starting point and works on the canvas from there.
