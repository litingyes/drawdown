# RFC 0005 · View and layout

- Status: Accepted (V1 implements a built-in layered engine; ELK/compound layout Deferred; V1.1 adds geometry-keyed reuse; V1.2 adds view selection and view-level grouping; V1.4 accepts theme geometry tokens as intent defaults; V1.5 implements the L2 soft constraints `align` / `order` / `pin`)
- Stage: fifth stage of the design conversation
- Corresponding decisions: L-001 … L-019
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

V1.1 adds a session-level `LayoutState` snapshot: the previous View, Layout and resolved Layout Intent. It is an adapter input for reuse, not part of the semantic IR.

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

| Algorithm                | Suits                             | Status                                 |
| ------------------------ | --------------------------------- | -------------------------------------- |
| Layered (Sugiyama / ELK) | Flows, dependencies, architecture | V1 built-in, simplified implementation |
| Stress / Force           | Relationship networks             | Deferred                               |
| Tree / Radial            | Hierarchies, hub-and-spoke        | Deferred                               |
| Graphviz                 | Other layouts                     | Deferred                               |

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
- V1 simplification: **flattened layout + derived container bounding boxes**. Lay out all nodes first, then expand the bounding box of a container's members into the container frame.

The consequence of this simplification: when a container's members are spread across several layers, the container frame spans layers and may overlap other containers. V1 avoids overlap through example constraints (nodes in the same group stay in the same layer band where possible); Compound Layout is the explicit next step.

## 7. Stability and ViewState

During continuous editing, the layout should not jump drastically on every change.

Design:

- Keep the Previous Layout as a soft reference for the next layout.
- Interactive dragging produces Layout Overrides, not semantic changes.
- Layout overrides belong to an **independent ViewState** and enter neither the DSL nor the Semantic IR.
- Revision + Cache + Stale Result Rejection.

V1.1 reuses the previous layout when a geometry key proves that every layout input is unchanged, and rematerializes metadata from the new View. When any geometry input changes it recomputes the full deterministic layout and never guides the engine with previous positions. Stable repositioning, ViewState and movement bounds remain deferred (L-012).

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

V1 can verify automatically: determinism, container containment, direction, text width; visual quality still needs human review.

## 10. V1 layout implementation

The built-in `layered` engine:

1. Compute the node/group projection from container capabilities.
2. Longest-path layering (DFS + back-edge guard).
3. Barycenter ordering (4 passes) to stabilize within-layer order.
4. Assign coordinates by direction (down / up / left / right).
5. Container bounding boxes: union of member node and child container rectangles + padding + title height.
6. Edge routing: orthogonal polylines across layers, straight lines within a layer, self-loops routed via a side loop.
7. Normalization: containers may extend past the canvas, so shift everything to keep coordinates non-negative.
8. Deduplicate adjacent points to guarantee deterministic output.
9. Incremental path: compare geometry keys; reuse geometry and rematerialize metadata, or recompute the full layout. See the [incremental view and layout specification](../spec/incremental-view-layout.md).

Parameters: `fontSize = 13`, `nodeGap = 56`, `layerGap = 120`, `padding = 40`, `groupPadding = 24`, `groupTitleHeight = 26`, `minNodeWidth = 120`, `nodeHeight = 48`. A resolved theme `geometry` object overrides these defaults; an explicit `LayoutOptions` field overrides the theme.

Text measurement: no font engine; a per-character heuristic (CJK full width, Latin 0.58 × font size); minimum node width 120, height 48.

## 11. Known limitations

- No Compound Layout: containers spanning layers will overlap.
- No cross-axis row alignment, no hard constraints and no layout diagnostics; the V1.5 soft constraints are layer-level only.
- No ELK adapter; no stable/incremental repositioning, only geometry-keyed reuse; no Web Worker layout execution.
- Text measurement is approximate; different font rendering may vary.
- Edge routing does not avoid nodes and may cross them.
- View groups are flattened boxes around their members; members spread across layers can produce wide or overlapping frames, like semantic containers.

These limitations are all recorded in the roadmap, and the interfaces stay unchanged so the implementation can be swapped.
