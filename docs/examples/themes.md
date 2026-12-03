<script setup>
import { data } from "../.vitepress/examples/examples.data.ts";
</script>

# Theme and rendering

Theme is a semantic visual mapping, not a set of CSS variables. It answers:
what shape, fill, stroke and text color should `service`, `critical` or a
`directed-edge` become?

The renderer then turns a Layout into a Scene Graph: a renderer-independent
list of rectangles, paths and text objects with stable ids and accessibility
attributes. The SVG backend serializes that Scene.

## Type becomes shape

<ThemeCompare id="theme-shapes" :example="data.examples['theme-shapes']" />

The built-in theme maps every graph type to a shape and a style. The mapping is
paint only; it does not change geometry. That is why the two renderings above
have identical node positions and canvas size.

| Type          | Shape             | Fill / stroke role       |
| ------------- | ----------------- | ------------------------ |
| `person`      | person            | warm accent              |
| `application` | rounded rectangle | blue accent              |
| `service`     | rounded rectangle | lighter blue             |
| `database`    | cylinder          | green                    |
| `queue`       | queue             | violet                   |
| `external`    | dashed rectangle  | neutral, dashed          |
| `note`        | note              | amber                    |
| `group`       | group frame       | soft background + border |

`diamond` is a supported Scene shape, but the built-in theme does not map any
type to it yet. A custom Theme could, once the Theme DSL takes effect.

## Traits add accents

Traits are semantic; the theme decides whether they change paint. The built-in
theme has three accents:

<ExampleCard id="theme-traits" :example="data.examples['theme-traits']" />

- `critical`: a thicker red stroke.
- `deprecated`: a dashed stroke.
- `externally-visible`: a teal stroke.

These accents are resolved after the base type style: type first, then traits.
They never change a node's size or position.

## Scene Graph and accessibility

A Scene object carries a renderer id such as `node:api` and, separately, a
semantic id such as `api`. The SVG backend emits:

```html
<rect data-semantic-id="api" role="img" aria-label="Order API" ... />
```

The top-level SVG also has `<title>`, `<desc>`, `role="img"` and an
`aria-label` taken from the graph title. Labels and attributes are XML-escaped
before they reach the document.

The Scene is also the unit of incremental rendering. Unchanged objects keep
their identity across updates; a patch lists added, updated and removed scene
ids. The SVG backend still serializes the whole Scene on every render; see
[Incremental sessions](/examples/incremental).

## What is not implemented

The custom Theme DSL is parsed and preserved, but **not applied**. A `theme`
block produces `W_THEME_NOT_APPLIED`; it does not change the rendering. The
Blueprint theme on this page is a plain `Theme` object defined by the docs, not
a language feature.

Components and slots, Canvas and HTML backends, export to PNG/PDF, and
keyboard navigation are still deferred. The built-in theme and the SVG backend
are the only production path in V1.

## What to try

Open [Theme shapes in the Playground](/playground?example=theme-shapes) and:

1. Switch Theme between Default and Blueprint. The SVG changes; the Layout tab
   does not.
2. Add `with critical` to a node. The stroke accent changes; geometry does not.
3. Switch to the SVG tab and search for `data-semantic-id`. Every node and edge
   has one.
4. Add a `<` or `&` to a label. The SVG text is escaped, not injected.
