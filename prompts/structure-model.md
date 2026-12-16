## The structure model

The artwork is described as a graph of two kinds of nodes.

**Entity**: a thing that exists in the artwork. It is either
- a *primitive*: one kind of visual object. Describe the appearance of one object here, or
- a *collection*: a group of multiple objects, including repeated instances of one primitive and objects created over time. List each member entity id once, even when the collection makes many instances of it. Describe the count, arrangement, or shared appearance on the collection. For example, a particle cloud has a collection node with the particle primitive as its single member id. Register group-level behaviors on the collection and individual-level behaviors on the member entities.

**Behavior**: a process, change, or relation applied to one or more entities, listed in `targets` by entity id. It can be a transformation of its targets (they move, grow, decay, recolor, split, ...) or a constraint between targets (one keeps a distance from another, one follows, one is bounded by, ...). A behavior that names several targets defines how those targets relate.

Each behavior carries one or more tags saying which dimension it acts in:
- `temporal`: it unfolds over time.
- `spatial`: it concerns position, arrangement, or geometry.
- `stylistic`: it concerns color, line, texture, or rendering.
- `user-interaction`: it responds to the viewer's mouse or keyboard.

Ids are short snake_case strings, unique across all entities and behaviors.
