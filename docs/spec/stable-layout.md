# Stable layout · V1.7 specification

- Version: 0.1
- Status: Accepted (implemented in `packages/layout` and `packages/pipeline`)
- Corresponding decisions: L-012, L-021
- Related: [RFC 0005 view and layout](../rfc/0005-view-layout.md), [V1.1 incremental view and layout](incremental-view-layout.md), [V1.5 layout constraints](layout-constraints.md), [V1.6 compound layout](compound-layout.md), [V1 IR](ir.md)

This specification defines stable repositioning: an opt-in layout mode that
guides a recomputed layout with the previous one so that an edit does not
reshuffle the whole diagram.

## 1. Purpose

The cold layout is deterministic and always possible: the same View and
`LayoutIntent` produce the same `LayoutResult`. It is also stateless. Once any
layout input changes — a label, a node, an edge, a constraint — the next layout
is computed from scratch and every node can move.

During continuous editing that is the wrong experience. Adding one node should
not recenter every layer, and removing one edge should not pull every
downstream node upward.

V1.1 solved the cheap half: reuse geometry when a geometry key proves that
every input is unchanged. Stable repositioning solves the other half: when
geometry must be recomputed, the previous placement becomes a soft reference
for layering, in-layer order and layer offsets. It is a separate quality
contract, because a stable layout cannot promise byte equality with a cold one.

The cold layout remains the reference path. The stable path is opt-in, it is
deterministic for the same `(view, intent, previous)` input, and it never
increases the node set or changes semantics.

## 2. Scope

Goals:

- Surviving blocks keep their layer and their in-layer order.
- A layer keeps its cross-axis start when its members survive; a changed layer
  is centered against the new cross extent.
- New blocks are inserted deterministically by declaration order.
- The cold layout, the View projection, the Scene Graph and the SVG output are
  unchanged when the mode is not selected.
- Movement is reported so tests, the Playground and future quality evaluation
  can measure stability.
- The layered engine, `LayoutIntent`, `LayoutResult` and `LayoutEngine` stay
  interchangeable.

Non-goals:

- `ViewState`, layout overrides produced by dragging, movement bounds and
  assisted mode. They need the interactive runtime and stay deferred (L-012).
- Hard constraints, cross-layer row alignment, container ports and the ELK
  adapter.
- Web Worker execution. The session stays synchronous.
- Changing the DSL, the Typed IR or the text projection. Stability is layout
  state, not document state.
- A different layout algorithm. Only the built-in layered engine reads the
  snapshot.

## 3. Terms

| Term                 | Meaning                                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Stable repositioning | A recomputed layout that preserves the previous layer, in-layer order and layer offset of surviving blocks.         |
| Placement snapshot   | The session-only record of where every block sat in the previous layout: scope, layer, index and cross-axis offset. |
| Stable layer         | `max(cold layer, previous layer)`, pushed further only when a snapped predecessor requires it.                      |
| Stable order         | The previous in-layer order of survivors, with new members merged in declaration order.                             |
| Layer offset         | The cross-axis start of a layer inside its scope content box.                                                       |
| Movement             | The kept, moved, added and removed node rectangles between two layouts.                                             |

## 4. Entry points and state

Stable repositioning is a `relayout` mode:

```ts
import { relayout } from "@drawdown/layout";

const first = relayout(view, undefined).state;

const next = relayout(editedView, first, { stability: "stable" });

next.geometry; // "recomputed"
next.movement; // { kept, moved, movedIds, added, removed }
next.state.snapshot; // the placement for the next edit
next.state.stability; // "stable"
```

A presentation session exposes the same mode:

```ts
import { PipelineSession } from "@drawdown/pipeline";

const session = new PipelineSession(text, { stability: "stable" });
const update = session.update(change);

update.stats.layout; // "reused" | "recomputed"
update.stats.movedLayoutObjects;
update.stats.keptLayoutObjects;
update.movement;
```

`LayoutOptions.stability` is not a geometry token. It does not enter the
geometry key. It only decides whether a previous snapshot guides the layout,
and it gates reuse together with the geometry key.

`LayoutState` carries the mode and the snapshot:

```ts
interface LayoutState {
  readonly view: ViewProjection;
  readonly layout: LayoutResult;
  readonly intent: LayoutIntent;
  readonly snapshot?: LayoutSnapshot;
  readonly stability?: "cold" | "stable";
}
```

`layout()`, `present()` and the CLI `build` command stay cold: they have no
previous layout, so stability has no meaning there. A one-shot render is always
the cold reference.

## 5. Placement snapshot

```ts
interface BlockSnapshot {
  /** Containment group id, or null for the root scope. */
  readonly scope: Id | null;
  readonly layer: number;
  readonly index: number;
  readonly crossOffset: number;
}

interface LayoutSnapshot {
  readonly blocks: ReadonlyMap<Id, BlockSnapshot>;
}
```

- `relayout` records the snapshot on every recompute, in both modes. A state
  whose snapshot is missing (for example one built by a caller) can only fall
  back to the cold layout.
- A block is a leaf node or a container block. A container's interior records
  its own blocks under the container's id.
- `scope` prevents a block that moved to another container from inheriting a
  previous layer or index. Such a block is treated as new.
- The snapshot is session state. It never enters the `LayoutResult`, the View,
  the Typed IR or the Scene, and it is not rendered.

## 6. Stable layering

For each scope, after the cold layer assignment (longest path plus `align`):

```
for id in ids sorted by (cold layer, declaration index):
  base   = cold layer
  hint   = previous layer when the previous snapshot has a block in the same scope
  wanted = hint === undefined ? base : max(base, hint)
  wanted = max(wanted, max(layer[predecessor] + 1))
  layer[id] = wanted
layers = compact(layers)
```

Rules:

- A survivor never moves to an earlier layer than it had. Removing an edge does
  not pull downstream nodes upward; the layout keeps the shape the user saw.
- A block can be pushed forward when a predecessor was snapped forward. The
  assignment is processed in a valid topological order (cold layer, then
  declaration order), so directed precedence always holds.
- A scope with `align` constraints skips the snapping pass: explicit intent
  keeps the cold layers, and stability still applies to the in-layer order.
- Layers are compacted afterwards. A fully removed layer therefore still shifts
  the layers after it; the contract is layer monotonicity, not absolute
  positions.
- New blocks, blocks that changed scope and scopes with no survivors use the
  cold layers.

## 7. Stable in-layer order

For each layer of a scope that has at least one survivor:

```
survivors keep their previous relative order
for each new member (declaration order):
  anchor = the largest previous index among survivors declared before it, or -1
  key    = survivor: previous index * 2
           new:      anchor * 2 + 1
sort by (key, declaration index)
```

The rule is a stable merge: a new block goes after the last surviving block
that was declared before it, or to the front when none was.

`order` and `pin` constraints are applied last and win over the stable order.
They are explicit intent, so a document that uses them may see survivors
reorder.

When a scope has no surviving member (a new scope), the cold barycenter passes
run instead; a new layer inside an existing scope follows the merge rule with
declaration order.

## 8. Stable placement

Layers are placed by the existing engine. Only two inputs are new:

- **Layer offset.** For each layer, collect the previous `crossOffset` of its
  surviving members. When exactly one value is found, the layer keeps it; when
  none is found (a new layer) or several are found (layers that were separate),
  the layer is centered against the new `maxCross`, exactly like the cold
  layout.
- **Cross extent.** The scope content width/height on the cross axis is
  `max(offset + layerExtent)` instead of `maxCross`. In the cold path these are
  equal, so cold output does not change.

Inside a layer, blocks are placed sequentially with `nodeGap` from the layer
offset, exactly as before. The flow axis is unchanged: layers still start after
the previous layer's extent plus `layerGap`.

Consequences:

- A block's rectangle changes only when its lane start, its own size, the sizes
  of blocks before it in the same layer, the sizes of its own layer on the flow
  axis, or the flow-axis extents of preceding layers change.
- A new wide node does not recenter the layers that did not change.
- Layer offsets from different layers may look less perfectly centered than a
  cold layout. Stability wins; a cold relayout is always available.

## 9. Movement

```ts
interface LayoutMovement {
  readonly kept: number;
  readonly moved: number;
  readonly movedIds: readonly Id[];
  readonly added: number;
  readonly removed: number;
}
```

- Movement is measured on node rectangles, in the new layout's node order.
  Group frames derive from their members and edges derive from their endpoints,
  so they are not counted separately.
- `kept + moved` is the number of surviving nodes; `added` counts nodes without
  a previous rectangle and `removed` counts previous nodes that are gone.
- `relayout` reports movement whenever a previous state exists. A reused layout
  reports `kept` survivors and no movement.
- `PipelineSession` exposes `movedLayoutObjects` and `keptLayoutObjects`, plus
  the full `movement` on the update.

## 10. Reuse, fallbacks and modes

The mode participates in reuse:

| Situation                                                           | Result                                                        |
| ------------------------------------------------------------------- | ------------------------------------------------------------- |
| Previous state, same mode, equal geometry key                       | `geometry: "reused"`; no movement                             |
| Previous state, other mode, equal geometry key                      | recompute in the requested mode                               |
| Stable request with a previous snapshot and the same direction      | stable recompute                                              |
| Stable request without a snapshot, or with another direction        | cold recompute, new snapshot                                  |
| No previous state, invalid document, failed view or theme selection | cold / no layout; the session still clears stale state        |
| Geometry token change                                               | stable recompute with the new geometry; layers and order stay |

A direction change falls back to the cold layout because previous layers and
cross offsets belong to another flow axis. An invalid document clears the
`LayoutState`, so the next valid edit is a cold `full` layout with a fresh
snapshot; stability resumes from there.

## 11. Invariants

1. **Determinism.** The same `(view, intent, previous)` produces the same
   layout, snapshot and movement.
2. **Validity.** Sibling blocks in a scope never overlap, children stay inside
   their container frames, `align` / `order` / `pin` hold, directed edges
   connect strictly ordered layers, and edges attach to node boundaries.
3. **Cold equivalence when nothing changed.** A stable recompute of an
   unchanged View is byte-identical to the cold layout: the same layers, order
   and offsets. Stability only diverges when the structure changed.
4. **Layer monotonicity.** A survivor's layer is never earlier than its
   previous layer (compaction after a fully removed layer can shift it as a
   whole).
5. **Order preservation.** The relative order of survivors in a layer is
   unchanged unless `order` or `pin` overrides it.
6. **Locality.** Offsets and flow-axis starts are the only cross-layer inputs;
   an unaffected layer is not recentered by an edit in another layer.
7. **Presentation equivalence.** The Scene still equals a cold `buildScene` of
   the session's current `LayoutResult`; unchanged nodes keep their Scene
   object identity.

## 12. Limits

- Only the built-in layered engine reads the snapshot. A replacement engine
  receives the same `LayoutIntent` and must define its own stability contract.
- Layers can drift outward over a long editing session: removing edges never
  pulls blocks back. A cold relayout (a fresh `PipelineSession`, `layout()` or
  a new document open) is the explicit reset.
- Layer offsets are reused per layer, so columns or rows may be less centered
  than a cold layout after several structural edits.
- Barycenter crossing reduction is skipped in a scope with survivors; a new
  node can introduce crossings that a cold layout would remove.
- No `ViewState`, no movement bounds, no manual overrides, no Web Worker.
- A stable relayout is a full deterministic layout with a guided structure; it
  is not an incremental geometry patch.

## 13. Tests and metrics

- `test/layout/stability.test.ts`: cold equivalence, layer snapping, order
  merging, offset reuse, constraint precedence, compound containment, movement
  counts, determinism, mode switching, direction fallback and a deterministic
  edit sequence over a compound document.
- `test/pipeline/stability.test.ts`: the initial cold chain, an edit that moves
  no survivor, Scene object identity, property reuse, invalid recovery, a
  direction change and a theme geometry change.
- `test/layout/compat.test.ts` and the golden SVGs are unchanged: the cold path
  keeps its V1.5/V1.6 bytes.
- `test/docs/stability.test.ts` runs the documented example sequence against a
  cold and a stable session and locks the movement counts.

## 14. Example

```draw
graph "Checkout" {
  customer: person "Customer"
  web: application "Web Store"
  api: service "Orders API"
  pay: service "Payments"
  db: database "Orders DB"
  queue: queue "Events"
  customer -> web
  web -> api
  api -> pay
  api -> db
  api -> queue
}
```

The default direction is `down`. The layout has four layers: customer, web,
api, and the last row with pay / db / queue.

**Adding a node to the last row.** Append

```draw
audit: service "Audit log with a very long label"
api -> audit
```

The cold layout recenters the three earlier layers because the row grows wider;
customer, web and api all move. The stable layout keeps every surviving
rectangle exactly where it was and places `audit` after `queue`: `kept = 6`,
`moved = 0`, `added = 1`.

**Removing an edge.** Delete `web -> api`. The cold layout collapses the graph
into two layers and moves five nodes. The stable layout keeps every rectangle
and every layer: `moved = 0`.

**A property edit.** Adding `{ timeout: 30 }` to `api` changes no geometry
input, so the geometry key is equal and the layout is reused with zero movement.

## 15. V1.7 implementation status

- Landed: `LayoutStability`, `LayoutSnapshot`, `LayoutMovement`,
  `layoutScopes`, the snapshot-guided layer / order / offset pass,
  `relayout` mode gating, `PipelineSession` stability, movement statistics.
- Not landed: `ViewState`, assisted dragging, movement bounds, layout
  overrides, an ELK adapter and any worker execution.
- The cold layout, the View projection, the Scene Graph and the SVG backend are
  byte-identical when stability is not selected.
