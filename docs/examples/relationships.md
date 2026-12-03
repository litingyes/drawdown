<script setup>
import { data } from "../.vitepress/examples/examples.data.ts";
</script>

# Relationships

A relationship is a first-class object with its own id, type, traits and
properties. The four operators express semantic direction; they do not
describe line style. Dashes, thickness and arrowheads belong to the theme.

## Four operators

| Syntax    | Relationship type          | Ends                   |
| --------- | -------------------------- | ---------------------- |
| `a -> b`  | `graph:directed-edge`      | source = a, target = b |
| `a <- b`  | `graph:directed-edge`      | source = b, target = a |
| `a <-> b` | `graph:bidirectional-edge` | source = a, target = b |
| `a -- b`  | `graph:undirected-edge`    | end = a, end = b       |

<!-- prettier-ignore -->
<ExampleCard id="rel-operators" :example="data.examples['rel-operators']" />

The renderer reads `directed` and `bidirectional` from the layout edge. An
undirected edge has no arrowhead; a bidirectional edge has one at both ends.
Changing a label does not change direction.

## Chains

A chain is a sequence of endpoints and operators:

```draw
a -> b <- c -> d
```

Links resolve in textual order. The first link is `a -> b`; the second is
`c -> b` because `<-` swaps the endpoints; the third is `c -> d`. A chain is a
compact way to declare several edges, not a new kind of relationship.

<!-- prettier-ignore -->
<ExampleCard id="rel-chain" :example="data.examples['rel-chain']" />

Chains cannot carry a label (`E_CHAIN_LABEL`) and cannot carry traits. If a
link needs a label or a trait, write it as a separate edge declaration.

## Named relationships

```draw
read = api -> db: "read" with critical {
  latency: 20
}
```

The alias before `=` gives the relationship a stable identity. This matters for
AI edits and for text projection: a named edge can be updated without
rewriting its neighbours. The label after `:` is the display text; the trait
and property block are semantic data like a node's.

<!-- prettier-ignore -->
<ExampleCard id="rel-named" :example="data.examples['rel-named']" />

In V1 an edge trait does not change the line style. The built-in theme only
uses `directed` / `bidirectional` for markers and the edge style for paint. A
custom theme that maps edge traits is future work.

## Endpoints and scope

An endpoint is a qualified name. A single name resolves in the current scope
and then walks up; a dotted path starts at the root, then the current scope.
An undeclared single name creates an implicit node; an undeclared dotted path
stays unresolved and is a warning in Draft.

The View projects an edge only when both resolved ends are nodes. An edge to a
group is valid in the model, but it is omitted from the projection; use the
group's members if the connection matters visually.

## What to try

Open [Relationships in the Playground](/playground?example=rel-operators) and:

1. Swap `->` for `<-` on one edge. The arrowhead moves to the other end.
2. Turn `a -> b` into `a <-> b`. Both ends get an arrowhead; geometry stays.
3. Add `: "label"` to a chain link. The compiler rejects it with
   `E_CHAIN_LABEL`; write the link as a separate edge instead.
4. Name an edge and add a property. The model changes; the diagram usually
   does not.
