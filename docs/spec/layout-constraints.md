# Drawdown layout constraints · V1.5 specification

- Version: 0.1
- Status: Accepted (consistent with `packages/compiler`, `packages/view`, `packages/layout` and `packages/pipeline`)
- Corresponding decisions: S-018, L-009, L-019
- Related: [RFC 0005 · View and layout](../rfc/0005-view-layout.md), [V1 grammar specification](grammar.md), [V1.2 view selection](view-selection.md), [V1.1 incremental view and layout](incremental-view-layout.md), [V1 IR specification](ir.md)

This specification defines the L2 soft constraints a `view` may express:
same-layer alignment, within-layer order and cross-axis pinning. Constraints
are a projection concern. They never enter the Typed IR, the grammar version or
the format version.

## 1. Scope

Goals:

- Let a view say which nodes belong on one layer, which order they take inside
  a layer, and which node sits at a layer's cross-axis edge.
- Keep the DSL change minimal: the three options are ordinary property values,
  so the lexer, parser, CST and formatter need no new syntax.
- Resolve every reference at compile time, so layout never looks names up.
- Keep the layout deterministic and the incremental geometry key honest.
- Keep documents without constraints byte-identical to V1.4.

Non-goals:

- Cross-layer order constraints (`A` before `B` along the flow axis). Layers
  already express that; use a relationship or `align` instead.
- Cross-axis row alignment (straight rows across several layers). That needs a
  row grid and belongs to a later layout milestone.
- `spacing`, `layout` or other intent fields in the view block; spacing stays a
  theme geometry token, and the engine stays fixed to `layered`.
- Hard constraints: coordinates, ports, canvas corners or `ViewState`.
- Layout diagnostics. The engine reports geometry only, never diagnostics.
- Per-caller constraint overrides from the CLI or the Playground. The view
  block is the only declaration surface in V1.5.

## 2. Syntax

The existing `ViewDeclaration = "view" String PropertyBlock` grammar is reused;
V1.5 adds no token, keyword or grammar production. The options are ordinary
array values:

```draw
view "Observability" {
  direction: right
  align: [["gateway", "metrics"]]
  order: [["audit", "validate"]]
  pin: [["enrich", end], ["ingest", start]]
}
```

| Option  | Type            | Meaning                                                        |
| ------- | --------------- | -------------------------------------------------------------- |
| `align` | array of arrays | each inner array is a group of nodes that must share one layer |
| `order` | array of pairs  | inside one layer, the first node comes before the second       |
| `pin`   | array of pairs  | `[node, start]` / `[node, end]` puts a node at a layer's edge  |

An option that is absent or an empty array has no effect. Unknown options keep
their V1.2 behaviour: `W_UNSUPPORTED_VIEW_OPTION`.

### 2.1 Reference spelling

A reference is a string. It is resolved exactly like an id selector from
[view selection](view-selection.md): the current scope first, then the
scope-qualified name, then an explicit `id:`. A dotted path is written as a
quoted string (`"core.identity"`); a single-segment alias may be bare
(`gateway`). The formatter quotes bare words uniformly, like every other
property value. Every reference must name a node: a relationship or a container
(group) is not a valid constraint target. When an option key is repeated, the
last declaration wins, matching the view's other options.

## 3. Resolution and normalized form

References resolve at compile time, while the symbol table is still available.
The compiler stores ids in `ViewSpec.constraints`:

```ts
interface ViewConstraintSpec {
  readonly align: readonly (readonly Id[])[];
  readonly order: readonly (readonly [Id, Id])[];
  readonly pin: readonly { readonly id: Id; readonly side: "start" | "end" }[];
}
```

The declaration order inside each array is preserved, because `order` applies
pairs in that order. Projection later turns this into `ViewConstraints` on the
`ViewProjection`; layout only ever sees ids.

## 4. Validation and diagnostics

A malformed option, an unknown target, a relationship or container target and a
duplicate target are reported as `W_VIEW_INVALID`. Draft mode reports a warning and the
option item is dropped; Strict mode escalates the same diagnostic to an error.
The invalid item never reaches the View.

| Case                                               | Result                   |
| -------------------------------------------------- | ------------------------ |
| option is not an array                             | whole option dropped     |
| an `align` group is not an array of strings        | that group dropped       |
| an `align` group has fewer than two distinct nodes | that group dropped       |
| a node appears in more than one `align` group      | later membership dropped |
| an `order` item is not exactly two strings         | that item dropped        |
| an `order` item names the same node twice          | that item dropped        |
| both `[a, b]` and `[b, a]` are declared            | later item dropped       |
| a `pin` side is not `start` or `end`               | that item dropped        |
| a node is pinned more than once                    | later item dropped       |
| a reference resolves to a relationship             | that item dropped        |
| a reference resolves to a container (group)        | that item dropped        |
| a reference does not resolve                       | that item dropped        |

A document whose only problems are these warnings is still `valid` in Draft and
can be projected and rendered without the dropped items.

## 5. Projection filtering

The same group may be reused by several views, and `include` / `exclude` decide
which nodes each view shows. Constraints therefore filter at projection time,
exactly like an edge that follows its visible endpoints:

- `align`: keep only visible nodes. A group with fewer than two remaining nodes
  is dropped.
- `order`: keep a pair only when both nodes are visible.
- `pin`: keep an item only when its node is visible.

Filtered constraints are not a diagnostic. When every item is filtered out, the
projection omits `constraints` entirely. A container is never a constraint
target, so a container id cannot satisfy one; the compiler rejects it, and a
projection called directly would drop it as non-visible. In V1.6 a semantic
container is a layout block, but constraints still resolve to nodes only.

## 6. Layout semantics

The engine keeps its frozen `LayoutEngine` interface; constraints arrive on the
`ViewProjection`. `LayoutIntent` still carries geometry scalars only.

### 6.1 `align` means one layer

In a `right` / `left` view a layer is a column; in a `down` / `up` view it is a
row. Aligning nodes therefore puts them in the same column or row. The group
lands on the latest layer among its members:

1. Compute the ordinary longest-path layering.
2. Merge each `align` group into one component and take the maximum base layer
   of its members as the component layer.
3. Fix every member at that layer; raise other nodes while any forward edge
   requires it. Edges that point into a member of the component are ignored by
   the raise step.
4. Drop empty layers and keep the relative order of the remaining layers.

A group whose members are already on one layer is a no-op.

### 6.2 `order` is a within-layer sequence

`order` runs after the barycenter passes. Pairs are applied in declaration
order: when the first node already precedes the second, nothing happens;
otherwise the first node is moved to immediately before the second. A pair whose
endpoints are not on the same layer is a no-op, because layering already decides
the flow-axis order.

Later pairs win when two pairs contradict each other, which keeps the result
deterministic. The compiler still rejects an exact reversal (`[a, b]` together
with `[b, a]`).

### 6.3 `pin` is a layer edge

`start` and `end` are relative to the cross axis: for `right` and `left` the
cross axis is vertical (`start` is top, `end` is bottom); for `down` and `up`
it is horizontal (`start` is left, `end` is right). A layer is partitioned into
pinned-start nodes, unpinned nodes and pinned-end nodes; each partition keeps
the sequence computed so far.

### 6.4 Precedence

`pin` > `order` > barycenter > declaration order. `align` acts first and
changes the layer set; `order` and `pin` then act on the merged layers. A node
that is both pinned and ordered therefore obeys the pin.

### 6.5 Conflicts and limits

Alignment is a hard equality on layers. When a directed path connects two
members, at least one relationship must contradict the flow; the engine still
draws it, possibly inside a layer or against the flow. The layout layer has no
diagnostic channel, so this is documented rather than reported. Prefer aligning
nodes that are not connected.

### 6.6 Compound layout scopes

V1.6 turns semantic containment into layout scopes. A constraint applies inside
one scope:

- an `align` group is applied only when every member is a direct child of the
  same scope;
- an `order` pair is applied only when both nodes are direct children of that
  scope;
- a `pin` is applied only when its node is a direct child of that scope.

Constraints that span containers are ignored, because a container interior is
laid out independently from its siblings; layout stays diagnostic-free.
View-level groups are flat overlays, so their nodes share the root scope and the
V1.5 behaviour is unchanged. See the
[V1.6 compound layout specification](compound-layout.md).

## 7. Determinism and incremental reuse

- The layout stays deterministic: the base ordering, the barycenter passes, the
  "later pair wins" rule and the stable pin partition together define one
  result for one input.
- The constraints are part of the geometry key. A constraint change recomputes
  the layout; an unchanged key reuses the previous geometry exactly as before.
- The constraints are part of the view header, not of a projected item. A
  constraint-only edit therefore keeps every View item but changes the header.
  `PipelineSession` reports `relaid` for such an edit, because the geometry key
  changed.

## 8. Worked example

```draw
graph "Observability" {
  view "Side by side" {
    direction: right
    align: [["gateway", "metrics"]]
  }

  client: application "Client"
  gateway: service "Gateway"
  metrics: service "Metrics"
  store: database "Store"

  client -> gateway
  gateway -> store
  metrics -> store
}
```

Without constraints the engine assigns `client` and `metrics` to layer 0,
`gateway` to layer 1 and `store` to layer 2. `align` pulls `metrics` forward to
layer 1, so `gateway` and `metrics` share one column, `client` stays ahead of
them and `store` follows both.

## 9. Limits and next steps

- Cross-axis row alignment across layers needs a row grid and a different
  placement algorithm.
- View-level spacing, `layout` selection and hard constraints stay deferred.
- Layout diagnostics (an ignored constraint, a flow contradiction) need a
  diagnostic channel on `LayoutResult`; the layout stays diagnostic-free.
- Compound layout is implemented in V1.6; the remaining scope limit is that a
  constraint whose members live in different containers is ignored.
