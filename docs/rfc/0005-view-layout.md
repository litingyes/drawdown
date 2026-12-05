# RFC 0005 · View and layout

- Status: Accepted (V1 implements a built-in layered engine; ELK Deferred; V1.1 adds geometry-keyed reuse; V1.2 adds view selection and view-level grouping; V1.4 accepts theme geometry tokens as intent defaults; V1.5 implements the L2 soft constraints `align` / `order` / `pin`; V1.6 implements compound layout; V1.7 adds opt-in stable repositioning)
- Stage: fifth stage of the design conversation
- Corresponding decisions: L-001 … L-020
- Implementation: `packages/view/src/*`, `packages/layout/src/*`, `packages/pipeline/src/*`

## 1. A View is a projection, not a diagram

A View answers: what to select from the Model, and how to organize it.

- A View defines no SVG and no coordinates.
- The same Model can produce multiple Views.
- View-level Grouping is View organization and does not enter the Model.

V1's projection was “show everything”. V1.2 adds named views, `include` / `exclude` selectors and view-level `groups`; see the [view selection specification](../spec/view-selection.md). Direction still comes from the selected view unless the caller overrides it.

## 2. Layout Graph is independent

The semantic graph and the layout graph are two objects:

| Semantic Graph          | Layout Graph                          |
| ----------------------- | ------------------------------------- |
| Element / Relationship  | LayoutNode / LayoutEdge / LayoutGroup |
| Stable IDs              | References semantic IDs               |
| No coordinates          | Has coordinates, sizes, paths         |
| Determined by the Model | Determined by the layout engine       |

The layout graph can be regenerated, cached, and recomputed by a replacement engine without changing the semantics.

V1.1 adds a session-level `LayoutState` snapshot: the previous View, Layout and resolved Layout Intent. It is an adapter input for reuse, not part of the semantic IR. V1.7 adds a placement snapshot of every block (scope, layer, index and cross-axis offset) that stable repositioning consumes; it is session state too.

## 3. Layout Intent

Users express layout intent, not coordinates:

```
direction: right
align: [["A", "B"]]
order: [["B", "C"]]
pin: [["A", start]]
```

V1 implemented only `direction`. V1.5 implements the L2 soft constraints under
these names:

- `align` puts a group of nodes on one layer, which in a `right` view is one
  column and in a `down` view is one row.
- `order` fixes the cross-axis sequence of nodes that share a layer; the RFC's
  earlier `after` sketch is now `order`, and flow-axis ordering stays the job of
  relationships.
- `pin` puts a node at the `start` or `end` of its layer's cross axis; the
  earlier `A.left` sketch is now a direction-relative `start` / `end`.

`layout` and `spacing` stay out of the view block: the engine is fixed to
`layered`, and spacing is a theme geometry token (V1.4). The full contract is
in the [layout constraints specification](../spec/layout-constraints.md).

## 4. Three levels of layout control

| Level | Control           | Purpose                                                                                                           |
| ----- | ----------------- | ----------------------------------------------------------------------------------------------------------------- |
| L1    | Auto              | Fully automatic layout                                                                                            |
| L2    | Soft constraints  | Direction, same-layer alignment, within-layer order, cross-axis pin; spacing comes from the theme geometry (V1.4) |
| L3    | Explicit geometry | Fixed coordinates, ports, paths                                                                                   |

Principle: automatic first, constraints next, geometry last. AI should not generate `x: 300, y: 120`.

## 5. Layout algorithms

Do not ship only one algorithm:

| Algorithm                | Suits                             | Status                                |
| ------------------------ | --------------------------------- | ------------------------------------- |
| Layered (Sugiyama / ELK) | Flows, dependencies, architecture | V1.6 built-in compound implementation |
| Stress / Force           | Relationship networks             | Deferred                              |
| Tree / Radial            | Hierarchies, hub-and-spoke        | Deferred                              |
| Graphviz                 | Other layouts                     | Deferred                              |

Layout engines plug in through a `LayoutEngine` adapter:

```ts
interface LayoutEngine {
  id: string;
  layout(view: ViewProjection, intent: LayoutIntent): LayoutResult;
}
```

Freeze the two interfaces `Layout Graph` and `Layout Intent` first, then implement the ELK Adapter, so that swapping engines does not require overturning the language and semantic model.

## 6. Nesting and compound layout

Goal: child nodes are laid out inside containers, and containers can connect across layers.

- Compound Layout: a container lays out its interior first, then participates in the outer layer as a whole.
- Semantic Port and Layout Port are separate: a business interface and a connection point are not the same thing.
- V1.6 implementation: semantic containment is a layout scope. A container's direct children (nodes and child containers) are placed inside it; the result is wrapped in the group padding and title band, and the container becomes one block in its parent. Scopes recurse, and edges collapse to the lowest scope that separates their endpoints for layering while routing stays node-to-node.
- View-level groups are not scopes: they remain flat overlays whose frames derive from their members, exactly as V1.2 defined them.
- The flat simplification is gone for semantic containment: sibling containers never overlap. View groups can still span layers and overlap, by design. The full contract is in the [V1.6 compound layout specification](../spec/compound-layout.md).

## 7. Stability and ViewState

During continuous editing, the layout should not jump drastically on every change.

Design:

- Keep the Previous Layout as a soft reference for the next layout.
- Interactive dragging produces Layout Overrides, not semantic changes.
- Layout overrides belong to an **independent ViewState** and enter neither the DSL nor the Semantic IR.
- Revision + Cache + Stale Result Rejection.

V1.1 reuses the previous layout when a geometry key proves that every layout input is unchanged, and rematerializes metadata from the new View. When any geometry input changes it used to recompute the full deterministic layout with no guidance. V1.7 adds opt-in stable repositioning (L-021): with `stability: "stable"` a surviving block keeps its layer (never earlier), its in-layer order and its layer's cross-axis offset; only new blocks are merged and only affected layers move. A direction change, a missing snapshot or an invalid interval falls back to the cold layout, and the cold layout remains the reference. `ViewState`, assisted dragging and movement bounds remain deferred (L-012). The full contract is in the [stable layout specification](../spec/stable-layout.md).

## 8. Coordinates and geometry

- Units: logical CSS pixels.
- Coordinate systems: local coordinates + world coordinates; V1 outputs world coordinates directly.
- `Geometry` is separate from the Semantic IR.
- The layout result contains only: node rectangles, group rectangles, edge polylines, label points.
- The layout execution environment is planned as a Web Worker (L-014); V1 runs synchronously in the CLI process.

## 9. Quality evaluation

Metrics:

- edge crossings and lengths
- node overlaps
- container containment correctness
- label readability
- layout stability (movement before and after edits)
- cold-start time and incremental time

V1.6 can verify automatically: determinism, sibling non-overlap, container containment, direction and text width; visual quality still needs human review. V1.7 measures movement before and after an edit: how many node rectangles were kept, moved, added or removed.

## 10. V1.6 layout implementation

The built-in `layered` engine:

1. Build containment scopes from the projected group kinds; view groups stay flat overlays.
2. Collapse each edge to the lowest scope that separates its endpoints.
3. Process scopes bottom-up. Inside one scope: longest-path layering (DFS + back-edge guard), barycenter ordering (4 passes), then the scope's `align` / `order` / `pin`.
4. Assign coordinates inside each scope by direction (down / up / left / right); `left` and `up` mirror the flow axis inside the scope, never globally.
5. Wrap each container interior in `groupPadding` and `groupTitleHeight`; the container becomes one block in its parent.
6. Derive view-group frames from their member rectangles after placement.
7. Edge routing: orthogonal polylines across layers, straight lines within a layer, self-loops routed via a side loop, always between real node rectangles.
8. Normalize the root, shift everything to keep coordinates at or beyond the padding, and deduplicate adjacent points.
9. Incremental path: compare geometry keys; reuse geometry and rematerialize metadata, or recompute. A stable relayout passes the previous placement snapshot; a cold relayout does not. See the [incremental view and layout specification](../spec/incremental-view-layout.md) and the [stable layout specification](../spec/stable-layout.md).

Parameters: `fontSize = 13`, `nodeGap = 56`, `layerGap = 120`, `padding = 40`, `groupPadding = 24`, `groupTitleHeight = 26`, `minNodeWidth = 120`, `nodeHeight = 48`. A resolved theme `geometry` object overrides these defaults; an explicit `LayoutOptions` field overrides the theme.

Text measurement: no font engine; a per-character heuristic (CJK full width, Latin 0.58 × font size); minimum node width 120, height 48.

## 11. Known limitations

- Containers are layout blocks, but a constraint that references nodes in different scopes is ignored; cross-layer row alignment and hard constraints stay deferred.
- No layout diagnostics; the engine still reports geometry only.
- Edges are routed between node rectangles and may cross container frames; container ports and boundary attachment are deferred.
- No ELK adapter and no Web Worker. Stable repositioning is opt-in and layer-monotonic: it never pulls a surviving block to an earlier layer, so long edit sessions can drift outward and a cold relayout is the explicit reset.
- Text measurement is approximate; different font rendering may vary.
- View groups are flattened overlays around their members; members spread across layers can produce wide or overlapping frames. This is intentional and separate from compound containment.

These limitations are all recorded in the roadmap, and the interfaces stay unchanged so the implementation can be swapped.
