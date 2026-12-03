<script setup>
import { data } from "../.vitepress/examples/examples.data.ts";
</script>

# View and layout

A View answers what to select from the Model and how to organize it. It
contains no SVG and no coordinates. Layout is a separate projection that turns
a View into node rectangles, group frames and edge polylines.

V1's View is "show everything": every element becomes a node or a group, and
every relationship between nodes becomes an edge. Filtering and view-level
grouping are still deferred.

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

## Containers are derived

V1 uses flattened layout:

1. Lay out every node.
2. Expand each group frame around its members.
3. Route edges between node rectangles.

The group is not a coordinate system of its own. If a group's members are
spread across several layers, the frame spans those layers; it can become wide
and may overlap a neighbouring group. The examples avoid that by keeping
related members near each other, but it is a known simplification, not a
guarantee.

<ExampleCard id="view-groups" :example="data.examples['view-groups']" />

Two consequences matter:

- An empty group has no members and is not rendered.
- An edge to a group is omitted from the projection because the group is not a
  layout node. Connect its members instead.

## Determinism

The same source, registry and layout options produce the same View, the same
Layout and the same SVG. There is no randomness, no time-dependent ordering and
no locale-dependent number formatting. Numbers are rounded to two decimals.

That determinism is what makes the golden SVG tests meaningful: two renders of
the reference documents must be byte-identical. The browser Playground uses the
same code path, so its SVG matches the CLI for the same input and options.

## Limits

V1 applies only `direction`. `layout`, `spacing`, `align`, `after` and `pin`
are ideas from the layout intent design, not implemented DSL. View filtering,
view-level grouping and compound layout are on the [roadmap](/roadmap). Stable
repositioning after an edit is deliberately not promised: when geometry inputs
change, the session recomputes the full deterministic layout.

## What to try

Open [Containers in the Playground](/playground?example=view-groups) and:

1. Switch direction. The group frames re-derive around the new node positions.
2. Add a node to `data`. The frame grows; unrelated edges are re-routed.
3. Remove every member of a group. The group disappears from the Layout.
4. Compare the Layout tab before and after changing only a label. The geometry
   changes; changing only a property does not.
