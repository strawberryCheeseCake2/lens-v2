## The structure model

The artwork is described as a graph of two kinds of nodes.

**Entity**: a thing that exists in the artwork. It is either
- a *primitive*: a single kind of visual object (it may be instantiated many times, but every instance is the same kind of thing), or
- a *collection*: a group whose identity comes from its members, listed in `members` by entity id. A collection is worth its own node when something is true of the group that is not true of any one member (an arrangement, a shared rule, a whole that behaviors act on).

**Behavior**: a process, change, or relation applied to one or more entities, listed in `targets` by entity id. It can be a transformation of its targets (they move, grow, decay, recolor, split, ...) or a constraint between targets (one keeps a distance from another, one follows, one is bounded by, ...). A behavior that names several targets defines how those targets relate.

Each behavior carries one or more tags saying which dimension it acts in:
- `temporal`: it unfolds over time.
- `spatial`: it concerns position, arrangement, or geometry.
- `stylistic`: it concerns color, line, texture, or rendering.
- `user-interaction`: it responds to the viewer's mouse or keyboard.

Ids are short snake_case strings, unique across all entities and behaviors.
