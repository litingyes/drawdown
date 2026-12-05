<script setup>
import { data } from "../.vitepress/examples/examples.data.ts";
</script>

# View and layout

A View answers what to select from the Model and how to organize it. It
contains no SVG and no coordinates. Layout is a separate projection that turns
a View into node rectangles, group frames and edge polylines.

Without selectors the View is still "show everything": every element becomes a
node or a group, and every relationship between nodes becomes an edge. V1.2
adds named views, `include` / `exclude` selectors and view-level grouping, so
one model can produce several diagrams.

## Direction is layout intent

Direction belongs to the layout, not to the relationship syntax. A `view`
block can set it; a caller can override it; the Playground lets you compare all
four values.

<DirectionGallery id="view-direction" :example="data.examples['view-direction']" />

The source contains:

```draw
view "Wide" {
  direction: right
}
```

`right` and `down` are not different diagrams; they are the same View with a
different layout intent. The node order, the relationships and the labels are
identical. The deterministic layered engine places layers along the chosen
axis and then routes edges between them.

Open [View direction in the Playground](/playground?example=view-direction) and
switch the Direction control to see the same effect interactively.

## Selecting a view

A document may declare several views. `include` and `exclude` take single-key
selector objects; a match contributes the element and its subtree, and
exclusion wins. Edges stay only when both endpoints are still visible.

<ExampleCard id="view-select" :example="data.examples['view-select']" />

The source declares an `All` view and a `Clients and services` view. The first
one is the default; the second one includes applications, services and
databases, excludes the `deprecated` trait, and therefore drops the `Legacy`
node together with its edge. The `Event Bus` queue is not included at all.

The same work is available from the CLI:

```bash
pnpm exec drawdown build platform.draw --view "Clients and services"
```

When no view is named, the first declared view is used. When no view is
declared, the default show-everything projection is used.

## View-level grouping

A view with `groups` no longer draws semantic containment frames. Instead, its
flat view groups organize the visible nodes; the model is untouched. Semantic
containment remains the default when a view has no `groups`, as the next
section shows.

<ExampleCard id="view-layer-groups" :example="data.examples['view-layer-groups']" />

Each group has a `name` and a `members` array. Members are nodes or containers;
a container contributes its visible descendants. A node belongs to the first
group that claims it, and nodes that no group claims stay at the top level.

## Layout constraints

A view can also steer the layout with the V1.5 constraints: `align` groups
nodes onto one layer, `order` fixes their sequence inside that layer, and `pin`
puts a node at a layer's cross-axis edge. In a `right` view a layer is a
column, so `align` makes nodes share a column.

<ExampleCard id="view-align" :example="data.examples['view-align']" />

On its own, `metrics` would start a second chain at layer 0. `align` lands the
group on the latest member layer, so `metrics` joins `gateway` in the middle
column while `client` stays ahead and `store` follows both.

<ExampleCard id="view-order-pin" :example="data.examples['view-order-pin']" />

`order` is applied pair by pair in declaration order, so `audit` moves before
`validate`. `pin` runs last: `enrich` goes to the end of the layer even though
it was declared second. The precedence is `pin` > `order` > barycenter >
declaration order.

Constraints belong to the view, not to the model. They are resolved at compile
time, filtered to the nodes the view shows, and never enter the IR. A document
without them keeps the V1.5 layout; container interiors are governed by the
[V1.6 compound layout specification](/spec/compound-layout). The constraint
contract is in the [V1.5 layout constraints specification](/spec/layout-constraints).

## Containers are compound blocks

A semantic container is a layout scope:

1. Lay out the container's direct children inside it.
2. Wrap that interior in the title band and padding; the container becomes one
   block.
3. Place the block in its parent, together with the other blocks and nodes.
4. Recurse into nested containers.

A container is therefore one unit at its parent level. Sibling containers are
separated by the normal layer and node gaps and cannot overlap, and a node from
one container can no longer appear inside another container's frame.

<ExampleCard id="view-groups" :example="data.examples['view-groups']" />

Nesting follows the same rule at every level: `platform` lays out `edge` and
`core`, `edge` lays out `gateway`, and `core` lays out `api` and `db`.

<ExampleCard id="view-compound" :example="data.examples['view-compound']" />

Two consequences matter:

- An empty container has no interior and is not rendered; a container whose
  only members are empty containers disappears too.
- An edge to a container is omitted from the projection because a container is
  not a layout node. Connect its members instead.

View-level groups are different: they remain flat overlays. A view with
`groups` replaces semantic containment, so those frames still expand around
their members and may span layers.

## Determinism

The same source, registry and layout options produce the same View, the same
Layout and the same SVG. There is no randomness, no time-dependent ordering and
no locale-dependent number formatting. Numbers are rounded to two decimals.

That determinism is what makes the golden SVG tests meaningful: two renders of
the reference documents must be byte-identical. The browser Playground uses the
same code path, so its SVG matches the CLI for the same input and options.

## Limits

`layout` and `spacing` remain design ideas rather than DSL: the engine is
fixed to `layered` and spacing is a theme geometry token. View constraints are
layer-level and apply inside one layout scope; a constraint that spans
containers is ignored, and cross-axis row alignment, hard constraints and
layout diagnostics are deferred. View groups are still flat: nested groups,
group order inside a group and property/label selectors are deferred. Edges are
routed between node rectangles after placement, so they may cross a container
frame. Cross-file import is still on the [roadmap](/roadmap). Stable
repositioning after an edit is deliberately not promised: when geometry inputs
change, the session recomputes the full deterministic layout.

## What to try

Open [Containers in the Playground](/playground?example=view-groups) and:

1. Switch direction. Each container mirrors its own interior and the outer
   blocks follow the new flow axis.
2. Add a node to `data`. The block grows and the other containers move.
3. Remove every member of a group. The group disappears from the Layout.
4. Compare the Layout tab before and after changing only a label. The geometry
   changes; changing only a property does not.
5. Open [Nested containers](/playground?example=view-compound) and add a node
   inside `core`. Only the `core` block and its parent change size.
6. Open the `view-select` example first without a selected view, then with the
   `view` query parameter. The node set changes; the source does not.
