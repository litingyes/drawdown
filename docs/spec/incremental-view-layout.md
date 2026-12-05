# Incremental view projection and layout · V1.1 specification

- Version: 0.1
- Status: Accepted (implemented in `packages/view`, `packages/layout` and `packages/pipeline`)
- Corresponding RFC: [0005 view and layout](../rfc/0005-view-layout.md)
- Related: [V1.1 incremental parsing and compilation](incremental.md), [V1.1 semantic dependency graph](dependency-graph.md), [V1.1 incremental scene rendering](incremental-rendering.md)

## 1. Purpose

Compilation is incremental, but a View and its Layout used to restart from scratch on every edit. This specification extends the session to the presentation stages:

```txt
previous View + Layout
          │
   text edit → compile (incremental)
          │
   dirty View projection
          │
   geometry-keyed layout reuse
          │
   same result as a full render
```

The invariant is:

> For every update, the View projection and the Layout result equal projecting and laying out the final document from scratch. Geometry is reused only when a fingerprint proves that every layout input is unchanged.

The session is a conservative reuse layer, not a second renderer. A cold `project()` and `layout()` remain the reference path.

## 2. Pipeline session API

```ts
import { PipelineSession } from "@drawdown/pipeline";

const session = new PipelineSession(text, { path: "diagram.draw" });

const update = session.update({ start, end, newText: "Orders" });

update.view; // ViewProjection | undefined
update.layout; // LayoutResult | undefined
update.scene; // SceneGraph | undefined
update.scenePatch; // ScenePatch | undefined
update.stats.mode; // "cached" | "projected" | "relaid" | "full" | "invalid"
update.stats.layout; // "reused" | "recomputed" | "none"
update.stats.scene; // "reused" | "patched" | "rebuilt" | "none"
update.stats.compile.mode; // the compiler session mode
```

`setText(text)` delegates to `CompilerSession.setText` and then applies the same presentation update. The session keeps the last `LayoutState` and Scene; an invalid or incomplete document has no View, no Layout and no Scene. Scene reuse and its patch are specified in [incremental-rendering.md](incremental-rendering.md).

A one-shot entry point mirrors the CLI:

```ts
import { present } from "@drawdown/pipeline";

const presented = present(compiled, { registry });

if (presented.status === "rendered") {
  presented.view;
  presented.layout;
}
```

`present` resolves the direction from the first view declaration unless an explicit `direction` is passed, exactly like the CLI. The registry must be the one used for compilation.

## 3. View projection reuse

### 3.1 Item fingerprints

Projected items are keyed by semantic id and compared field by field:

| Item  | Fingerprint                                                                     |
| ----- | ------------------------------------------------------------------------------- |
| Node  | `id`, `type`, `label`, `traits`, `shape`, `parentId`, `order`                   |
| Group | `kind`, `id`, `label`, `parentId`, `order`, `memberIds`                         |
| Edge  | `id`, `type`, `label`, `source`, `target`, `directed`, `bidirectional`, `order` |

`shape` and container capability come from the injected registry, so a registry change is observed. Properties, metadata, comments and whitespace do not enter the projection and therefore never dirty it.

### 3.2 Ordering, groups and edges

- Elements are projected in document order; `order` is the element index.
- A group's `memberIds` are the element ids whose parent is that container, in element order, including child groups.
- An edge is projected only when both resolved ends are projected nodes. Edges to containers are omitted exactly as in a full projection.
- A new element shifts the `order` of later elements; those items are rebuilt. This is intentional: the projection is order-sensitive.
- The view header (`id`, `name`, `direction`, `constraints`) is not part of any item fingerprint. A direction or constraint change reuses every item and produces a new header.

### 3.3 Counts and exactness

`reproject` returns `{ view, reused, rebuilt, removed }`:

- `reused` counts projected objects taken from the previous View;
- `rebuilt` counts changed or newly created items;
- `removed` counts previous items absent from the same category, including nodes that became groups, groups that became nodes, and edges that are no longer projected.

`reused + rebuilt` is the current item count. A first projection has `reused = 0`, `rebuilt = items`, `removed = 0`.

The builder is the same one used by `project()`, so the incremental result is structurally identical, including optional field presence and order.

## 4. Layout geometry reuse

### 4.1 LayoutState

```ts
interface LayoutState {
  readonly view: ViewProjection;
  readonly layout: LayoutResult;
  readonly intent: LayoutIntent;
  readonly snapshot?: LayoutSnapshot;
  readonly stability?: "cold" | "stable";
}
```

The state carries the View, the Layout and the resolved intent. Keeping the intent is required: changing `fontSize`, `nodeGap`, `layerGap`, `padding`, `groupPadding`, `groupTitleHeight`, `minNodeWidth`, `nodeHeight` or `direction` must invalidate geometry even when the View is unchanged. A change to the view constraints also invalidates geometry, because the constraints are part of the geometry key. `snapshot` and `stability` were added in V1.7 for [stable layout](stable-layout.md); they are session state and do not enter the geometry key.

### 4.2 Geometry key

The key is a canonical JSON fingerprint of every input that can change geometry:

- intent: `direction`, `fontSize`, `nodeGap`, `layerGap`, `padding`, `groupPadding`, `groupTitleHeight`, `minNodeWidth`, `nodeHeight`;
- view constraints: `align`, `order`, `pin`;
- nodes: `id`, `parentId`, `label`, `order`;
- groups: `id`, `kind`, `parentId`, `order`, `memberIds`;
- edges: `id`, `source`, `target`, `directed`, `bidirectional`, `order`.

The group `kind` is required because it decides whether a group is a compound
scope (`containment`) or a flat overlay (`view`); node `parentId` is redundant
with group membership today but keeps the key a function of every layout input.
Compound layout adds no other field: scope membership, block order and the
collapsed edges all derive from the same projected fields.

These fields are deliberately absent because they do not affect geometry and are rematerialized from the current View:

- node `type`, `traits`, `shape`;
- group `label`;
- edge `label`;
- view `id`, `name`.

If a future layout input is added, it must be added to the key; if a field only affects metadata, it must be rematerialized.

### 4.3 Rematerialization

When the key is equal and a previous state exists:

1. Nodes keep cached `x`, `y`, `width`, `height`; other fields come from the current View.
2. Edges keep cached `points`; `labelPoint` is recomputed from those points, so an edge label can appear or disappear without moving the edge.
3. Groups keep cached rectangles; they are sorted by depth and declaration order exactly as in a full layout; groups without cached geometry are the empty groups a full layout skips.
4. Canvas `width`, `height` and the output `direction` come from the cached result and the resolved intent.

The result is a fresh `LayoutResult` object with the cached geometry and current metadata. No previous coordinate guides the engine.

### 4.4 Fallback

A full `layoutLayered` run is used when:

- there is no previous state;
- the geometry key differs;
- a cached node or edge rectangle/point is missing (defensive).

The fallback is normal. It can reposition existing nodes. Since V1.7 a caller can
opt into [stable layout](stable-layout.md) instead: when the geometry key
differs, the previous placement guides layering, in-layer order and layer
offsets, so survivors keep their place. The cold fallback stays the reference
and the stable path has its own contract.

## 5. Mode selection

`stats.mode` describes the presentation path; `stats.compile` describes the compiler path and may differ.

| Mode        | Preconditions                                                                                       | Work                                                  |
| ----------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `cached`    | previous presentation exists; view header unchanged; no item rebuilt or removed; geometry key equal | reuse the View and the Layout                         |
| `projected` | previous presentation exists; View items or header changed; geometry key equal                      | dirty projection; rematerialize Layout metadata       |
| `relaid`    | previous presentation exists; geometry key changed                                                  | dirty projection as needed; full deterministic layout |
| `full`      | no previous renderable presentation (initial or after recovery)                                     | full projection and cold layout                       |
| `invalid`   | the compilation state is not `valid`                                                                | no View, no Layout; clear the cached state            |

`stats.layout` stays `reused` or `recomputed`: stable repositioning is a
recompute variant, not a fifth mode. Its movement counters are described in
[stable-layout.md](stable-layout.md).

Typical edits:

| Edit                                                   | Compile           | Presentation |
| ------------------------------------------------------ | ----------------- | ------------ |
| comment, whitespace, property, metadata                | cached or patched | `cached`     |
| trait, type/shape (same kind), edge label, group label | patched           | `projected`  |
| node label, add/remove node or edge, direction         | any               | `relaid`     |

## 6. Invalid documents and recovery

- Only a `valid` compilation state produces a View and a Layout.
- An edit that makes the document `invalid` or `incomplete` clears the cached View, Layout and `LayoutState`. The session never returns the previous presentation as if it were current.
- The next valid edit is a `full` update: it projects and lays out from scratch. This prevents a stale result from crossing an invalid interval.
- An out-of-range change still throws `RangeError` and leaves the session untouched.

## 7. Equivalence and diagnostics

The public result of every update is an ordinary `CompileResult` plus optional `view` and `layout`. The test suite compares each update against a fresh `compile` → `project` → `layout` chain:

- `state`, AST, CST, source map, views, themes, imports and diagnostics come from the compiler session;
- `view` is deep-equal to `project(compiled.state.document, options)`;
- `layout` is deep-equal to `layout(view)`.

Both calls use the same registry. No test asserts wall-clock duration; equivalence and no-stale-results are the requirements.

## 8. Limits

V1.1 intentionally stops at geometry reuse:

- lexing is still whole-document and parse windows are top-level statements (see [incremental.md](incremental.md));
- the View projection traverses every element and relationship; it reuses objects but not traversal;
- layout is reused or recomputed; the opt-in [stable path](stable-layout.md) guides a recompute with the previous placement, but geometry is never patched incrementally, and there is still no movement bound and no `ViewState`;
- rendering keeps the Scene Graph incremental, but the SVG backend still serializes the whole Scene; see [incremental-rendering.md](incremental-rendering.md);
- View selection and view-level grouping are handled by reprojection (see [view-selection.md](view-selection.md)); compound scopes are rebuilt from the projected group kinds and membership on every full layout; cross-file import remains out of scope;
- the session is synchronous and not safe for concurrent callers.

Stable repositioning landed in V1.7 (M2, L-012) as an opt-in mode with its own
quality contract, because it cannot promise equality with a cold layout. The
`ViewState`, assisted dragging and movement bounds remain deferred.

## 9. Tests and metrics

- scripted edits for every presentation mode: comment, property, trait, type, edge label, group label, node rename, add/remove, direction and invalid recovery;
- a deterministic value-edit fuzz over quoted labels and property values, comparing every update against the full chain;
- a deterministic structural fuzz that corrupts the document, asserts equivalence on invalid states, and recovers to the last valid text;
- reuse assertions: unchanged View items keep object identity; metadata-only changes keep geometry; label and structural changes recompute it;
- Scene patch assertions: every update equals a cold `buildScene`, and unchanged Scene objects keep their identity;
- option changes (`fontSize`, `nodeGap`, `minNodeWidth`, `nodeHeight`, explicit direction) must never be hidden by a stale `LayoutState`;
- a flat-geometry lock pins the V1.5 `LayoutResult` fingerprints for documents without containment groups, so compound layout cannot silently move them;
- compound relayout assertions (label change recomputes, property change reuses, every update equals a cold layout) use the same full-chain comparison as the flat cases;
- stable repositioning has its own test files (`test/layout/stability.test.ts`, `test/pipeline/stability.test.ts`); they assert that the cold path is unchanged, that survivors keep layer and order, that movement is reported, and that a stable Scene still equals a cold `buildScene` of the current layout;
- existing formatter, CST, compiler and golden SVG tests remain unchanged.
