<script setup>
import { data } from "../.vitepress/examples/examples.data.ts";
</script>

# Model

The Model is what exists and how it relates. A `.draw` document declares
elements inside a graph; the compiler resolves names into a Typed IR, and
every other layer is a projection of that IR.

## Nodes and types

```draw
customer: person "Customer"
```

An element has an alias (`customer`), an optional type (`person`), a label
(`"Customer"`), optional traits and optional properties. The alias is the
local name; the label is the human text. If the label is omitted, the alias is
used.

<!-- prettier-ignore -->
<ExampleCard id="model-types" :example="data.examples['model-types']" />

<ExampleCard id="model-types-data" :example="data.examples['model-types-data']" />

The built-in vocabulary has eight node types. The type is semantic, not a
shape: the theme maps it to a shape and paint. That is why the same source can
render differently under another theme without changing the model.

| Type          | Shape in the default theme | Typical meaning                 |
| ------------- | -------------------------- | ------------------------------- |
| `node`        | rounded rectangle          | generic element                 |
| `person`      | person                     | human actor                     |
| `application` | rounded rectangle          | user-facing application         |
| `service`     | rounded rectangle          | backend service                 |
| `database`    | cylinder                   | data store                      |
| `queue`       | queue                      | message queue or stream         |
| `external`    | dashed rectangle           | third-party or out-of-scope     |
| `note`        | note                       | visible note rendered as a node |

A type can be omitted (`customer: "Customer"`) and defaults to `node`. An
unknown type is a warning in Draft and an error in Strict; see
[Compiler and diagnostics](/examples/compiler).

## Groups are scopes

A group is both a container and an element of its parent scope. Children are
declared inside the group block, and the group's frame is derived from its
members.

<!-- prettier-ignore -->
<ExampleCard id="model-groups" :example="data.examples['model-groups']" />

Name resolution follows two rules:

- A single-name reference looks in the current scope, then walks up the
  parent scopes.
- A dotted reference looks at the root scope first, then the current scope.
  `platform.core.orders` is a root-qualified path; `core.orders` from a sibling
  scope is not.

Aliases are unique within their scope. The same alias can exist in different
groups; the qualified id keeps them apart. A duplicate in one scope is
`E_DUPLICATE_SYMBOL`.

Containment is also a layout scope: a container lays out its interior first,
then participates in its parent as one block, so sibling containers cannot
overlap. See the [V1.6 compound layout specification](/spec/compound-layout)
and [View and layout](/examples/views).

## Properties, traits and annotations

Elements carry semantic data that does not affect geometry:

<!-- prettier-ignore -->
<ExampleCard id="model-data" :example="data.examples['model-data']" />

- **Properties** are JSON-like values: strings, numbers, booleans, `null`,
  arrays and objects. Bare words such as `direction: right` become strings.
  The vocabulary may declare a property schema: a value that violates it is a
  Draft warning and a Strict error.
- **Traits** are semantic labels written with `with`. `critical`,
  `deprecated` and `externally-visible` have built-in theme accents; a trait
  does not add geometry.
- **Annotations** are written as metadata clauses (`@owner("platform")`,
  `@note("...")`). They become `core:annotation` objects targeting the
  declaring element.
- **`id`** is a reserved property. It must be a string, is extracted as the
  object identity, and does not stay in ordinary properties.

The compiler stores properties on the element, but the View projection and
layout do not read them. Changing `memory` or `runtime` cannot move a node;
changing a label or the topology can. Validation is semantic, not geometric:
`memory: "lots"` warns in Draft and fails in Strict, while an unknown property
stays allowed unless a vocabulary closes its schema.

## Implicit nodes

When an edge references an undeclared single-name alias, the compiler creates
an implicit node in the current scope. A later declaration augments the same
node instead of creating a second one.

<!-- prettier-ignore -->
<ExampleCard id="model-implicit" :example="data.examples['model-implicit']" />

Implicit creation is deliberately limited to single names. A dotted reference
to an undeclared path is not guessed: Draft keeps it unresolved and reports
`W_UNRESOLVED_REFERENCE`, while Strict reports `E_UNRESOLVED_REFERENCE`. That
difference is the subject of the
[compiler page](/examples/compiler).

## What to try

Open [Model in the Playground](/playground?example=model-groups) and:

1. Rename a group. Only the group label and its frame text change.
2. Add a node inside `core`. The group frame expands, but the semantic
   relationships do not change.
3. Remove a group's last child. The empty group is not rendered.
4. Change a property value. The diagram stays byte-identical.
5. Set `memory` to a string. Draft keeps the diagram with a warning; toggle
   Strict and the document becomes invalid.
