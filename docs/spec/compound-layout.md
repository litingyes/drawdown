# Drawdown compound layout · V1.6 specification

- Version: 0.1
- Status: Accepted (implemented in `packages/view` and `packages/layout`)
- Corresponding decisions: L-002, L-010, L-018, L-020
- Related: [RFC 0005 · View and layout](../rfc/0005-view-layout.md), [V1.2 view selection](view-selection.md), [V1.5 layout constraints](layout-constraints.md), [V1.1 incremental view and layout](incremental-view-layout.md), [V1 IR specification](ir.md)

This specification defines compound layout: a semantic container lays out its
interior first, then participates in its parent as one block. View-level
groups stay flat overlays and are not part of this recursion.

## 1. Scope

Goals:

- Make semantic containment a real layout scope, so a container has an interior
  coordinate system and sibling containers cannot overlap.
- Keep the layout graph, `LayoutIntent`, `LayoutResult` and the `LayoutEngine`
  interface unchanged.
- Keep every document without semantic containment groups byte-identical to
  V1.5, including view-level groups and the L2 constraints.
- Keep the incremental geometry key honest: the same key still implies the same
  geometry, and a cold layout remains the reference.
- Keep layout diagnostic-free and deterministic.

Non-goals:

- Ports; attaching an edge to a container boundary.
- Edge routing that avoids containers; container-aware paths.
- Cross-axis row alignment across layers, hard constraints, layout stability
  (stable repositioning landed in V1.7), `ViewState` and a Web Worker.
- Changing the DSL, the grammar, the Typed IR or the text projection.
- Changing how view-level groups select or organize nodes.

## 2. Terms

| Term              | Meaning                                                                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Layout scope      | The interior of one semantic container, or the root scope.                                                                                |
| Block             | One direct child of a scope: a leaf node, or a container wrapped in its interior.                                                         |
| Interior          | The placement of a scope's direct blocks before the outer chrome is added.                                                                |
| Chrome            | The group padding and title band wrapped around a container interior.                                                                     |
| Collapsed edge    | A Relationship projected to the direct scope where its endpoints separate: it drives layering between blocks, not between the real nodes. |
| View group        | A flat view-level group (`kind: "view"`); its frame derives from members and never forms a scope.                                         |
| Containment group | A semantic container projected with `kind: "containment"`; it forms a scope and becomes a block.                                          |

## 3. Projection contract

`ProjectedGroup` carries a `kind`:

```ts
type GroupKind = "containment" | "view";

interface ProjectedGroup {
  readonly kind: GroupKind;
  readonly id: Id;
  readonly label: string;
  readonly memberIds: readonly Id[];
  readonly parentId?: Id;
  readonly order: number;
}
```

- `containmentGroups()` emits `kind: "containment"`; `memberIds` are the
  selected direct children, including child containers.
- `viewGroups()` emits `kind: "view"`; `memberIds` are the visible leaf nodes,
  `parentId` is absent and the group never forms a scope.
- The group fingerprint used by incremental projection includes `kind`.
- A node whose `parentId` points at a view group is still a root block: view
  groups organize the drawing, not the layout hierarchy.

## 4. Scope tree

The layout builds a scope tree from the View projection:

1. Only `kind: "containment"` groups are scopes.
2. Direct children come from each container's `memberIds`; each id is claimed
   once, first claim wins.
3. A node is a root block when no containment group claims it.
4. Children of a scope are sorted by the projected `order` (the element index),
   with nodes and child containers in one sequence.
5. Empty scopes exist in the tree but produce no block (see §5).
6. `depth` is the number of containment ancestors; view groups have depth 0.

### 4.1 Edge collapse

For every projected edge:

1. Build the ancestor chain of each endpoint (root-first containment groups).
2. Find the longest shared prefix; the last shared group is the scope, or the
   root when the prefix is empty.
3. Map each endpoint to the direct child of that scope that contains it: a
   shared group, or the leaf node itself.
4. Add a collapsed edge with those block ids to that scope.

The collapsed edges drive layering, barycenter ordering and block sequence. The
real edge still stores its real node ids and is routed between the real node
rectangles after placement (§7.5).

A self-loop keeps its node as both endpoints and is skipped by layering, as in
V1. A relationship whose mapped endpoints are the same block is skipped at that
scope; its endpoints separate in a deeper scope.

## 5. Block model

Let `gp = intent.groupPadding` and `th = intent.groupTitleHeight`.

For a container `g` with interior placement extent `Cg` (width and height of
the content bounding box, independent of direction):

```text
blockWidth(g)  = Cg.width  + 2 * gp
blockHeight(g) = Cg.height + 2 * gp + th
childOffset    = (blockX + gp, blockY + th + gp)
```

A leaf node's block size is its measured node size, exactly as in V1.

With the default tokens a single 120×48 node produces a 168×122 block, which is
the same frame size V1.5 derived around that node. A container whose interior
is empty produces no block; if all members of a container are empty containers,
the container is empty too. Empty frames reserve no space and are omitted from
`LayoutResult.groups`.

## 6. Placement

Each scope is placed independently, bottom-up, by the deterministic layered
solver. Inside one scope:

1. Build directed predecessors/successors from the collapsed edges; skip
   undirected edges and self-loops, exactly as in V1.
2. Longest-path layering, with the visiting guard for cycles.
3. Apply the scope's `align` groups, then compact the layer indices.
4. Four barycenter passes, tie-broken by the scope's child order.
5. Apply `order`, then `pin`.
6. Measure each layer: axis extent is the largest block on the flow axis; cross
   extent is the sum of block sizes plus `nodeGap` between neighbours.
7. The flow-axis extent is the sum of layer extents plus `layerGap` between
   layers. The cross-axis extent is the largest layer cross extent.

Positions start at the scope's content origin `(0, 0)`; the canvas padding is
applied only at the root (§7.4). Cross-axis placement centers each shorter
layer inside the largest one, as in V1.

### 6.1 Direction

All scopes use the same `direction`. The flow axis is x for `right` / `left`
and y for `down` / `up`. For `left` and `up` the axis mirrors inside the scope:

```text
axisStart = axisExtent - cursor - layerAxis
```

where `cursor` includes the preceding layers and gaps. Cross-axis order is
unchanged. There is no global mirror, so a nested interior can never escape its
frame; for a flat document the result is identical to V1's post-canvas mirror.

### 6.2 Constraints inside one scope

A constraint belongs to the scope that owns its targets:

- `align`: the whole group is applied only when every member is a direct block
  of this scope; otherwise it is dropped at this scope.
- `order`: a pair is applied only when both ids are direct blocks.
- `pin`: an item is applied only when its id is a direct block.

Dropping is silent; layout stays diagnostic-free. A view with view-level groups
is flat, so all its nodes are root blocks and constraints behave as in V1.5. A
constraint that spans containers is ignored because interior spaces are
independent.

## 7. Assembly

### 7.1 Post-order sizing

The tree is processed bottom-up: a container's interior must be placed before
its block can enter its parent. A container's block size is then frozen and the
parent is placed with those block sizes.

### 7.2 Translation

The root is placed at the origin. A child block's absolute position is the
parent origin plus its relative placement. For a container block, the interior
is translated by the block origin plus `(gp, th + gp)`.

### 7.3 View groups

View groups are derived after all nodes and container blocks are placed:

1. Collect the rects of the visible members (leaf nodes).
2. Take their union.
3. Expand by `groupPadding`.
4. Move the top edge up by `groupTitleHeight`.

They remain flat overlays: a group whose members span several layers keeps a
frame that spans those layers and may overlap a sibling view group.

### 7.4 Normalization and canvas

All node and group rectangles are shifted so the minimum is at least `padding`.
The canvas is the shifted union plus `padding` on the right and bottom, so an
empty document stays `2 × padding` (80×80 by default). Numbers are rounded to
two decimals at output.

### 7.5 Edge routing and groups output

- Edges are routed after normalization, from the real source node rectangle to
  the real target node rectangle, using the V1 self-loop, same-layer and
  orthogonal rules.
- An edge label is placed at the half-length point of its polyline.
- Layout groups are sorted by `depth` ascending, then `order`. Parent frames
  paint first; child frames paint later. Containers of the same depth never
  overlap; a parent frame contains its child frames and their nodes.

## 8. Invariants

| Invariant               | Meaning                                                                                      |
| ----------------------- | -------------------------------------------------------------------------------------------- |
| No sibling overlap      | Two containment frames that are not ancestor/descendant never share area.                    |
| Containment             | Every node and child frame lies inside its nearest ancestor frame.                           |
| Flat compatibility      | A View without containment groups produces exactly the V1.5 Layout for every direction.      |
| View groups flat        | View group frames still span layers and are derived from members.                            |
| Determinism             | The same View, registry and intent produce the same `LayoutResult`.                          |
| Incremental equals cold | Every relayout equals a cold `layout()`; an unchanged geometry key reuses the cached result. |
| Empty stays empty       | Empty containers are omitted and reserve no space.                                           |

## 9. Incremental layout

The geometry key gains group `kind` and node `parentId` (the latter is already
implied by group membership, but the key stays a function of every layout
input). `LayoutState` and the session modes are unchanged:

- An unchanged key reuses the cached node rectangles, group rectangles and edge
  points, rematerializing labels and metadata from the current View.
- A changed key runs the full deterministic compound layout.
- Switching a view between semantic containment and view-level grouping changes
  the projected group ids and `kind`, so it recomputes.

## 10. Limits and next steps

- A container is a block and a constraint target must still be a node; a
  constraint that references nodes in different scopes is ignored.
- Edges are routed between nodes; they may cross container frames. Container
  ports and boundary attachment are deferred.
- Cross-axis row alignment across layers needs a row grid; hard constraints and
  layout diagnostics remain deferred.
- Previous-layout guidance landed in V1.7 as stable repositioning; `ViewState` and Web Worker
  execution are later milestones.
- The ELK adapter can replace the engine later because `LayoutEngine`,
  `LayoutIntent` and `LayoutResult` did not change.

## 11. Worked example

```draw
graph "Nested" {
  client: application "Client"

  platform: group "Platform" {
    edge: group "Edge" {
      gateway: service "Gateway"
    }

    core: group "Core" {
      api: service "API"
      db: database "Primary DB"
    }

    edge.gateway -> core.api
    core.api -> core.db
  }

  client -> platform.edge.gateway
}
```

With `direction: right` and the default geometry:

- `core` places `api` and `db` in two interior columns.
- `core`'s block is `core`'s interior plus `gp` on each side and `th + gp` above
  the interior.
- `platform` places `edge` and `core` as two blocks, then wraps them.
- The root places `client` and the `platform` block.
- `client -> platform.edge.gateway` drives the root layering as
  `client → platform` but is routed to the real `gateway` rectangle.
