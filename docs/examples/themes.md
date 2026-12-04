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

`diamond` is a supported Scene shape. A declared theme can map any type to it,
as the next section shows.

## Declare a theme

A `theme` block is a partial overlay on a built-in or declared base. The first
declared theme is applied by default; no warning is emitted.

<ExampleCard id="theme-custom" :example="data.examples['theme-custom']" />

Two themes are declared. `Paper` sets the background, font family, a type
style for `service`, a type style that maps `queue` to a diamond, a Trait
accent, edge paint and group paint. `Night` extends `Paper` and overrides the
dark parts, so it does not repeat the shared palette.

Keys are ordinary property values, so the theme is data, not code:

```draw
theme "Night" {
  extends: "Paper"
  background: "#0f172a"
  types: {
    service: { fill: "#1e293b", stroke: "#38bdf8", textColor: "#e2e8f0" }
  }
  edge: { stroke: "#64748b", labelColor: "#cbd5e1", labelBackground: "#0f172a" }
}
```

The full key table, inheritance and validation rules are in the
[V1.3 theme DSL specification](/spec/theme-dsl).

## Select a theme

The same source and layout can render with another declared theme. The second
card uses `Night`; nothing in the document changes except the selected theme.

<ExampleCard id="theme-custom-night" :example="data.examples['theme-custom-night']" />

Selection precedence is: an explicit `Theme` object, an explicit name or id,
the first declared theme, and finally the built-in `default`. From the CLI:

```bash
pnpm exec drawdown build platform.draw --theme Night
pnpm exec drawdown build platform.draw --theme blueprint
```

From the Playground, the Theme control lists `auto`, the built-ins and every
declared theme. The selection is kept in the `theme` query parameter, so a
themed example is linkable:

```text
/playground?example=theme-custom&theme=Night
```

An unknown name is a caller error, not a compile error: `present` returns
`unknown-theme`, a session reports `no-theme` without a stale Scene, the CLI
exits without writing a file, and the Playground falls back to `auto`.

## Traits add accents

Traits are semantic; the theme decides whether they change paint. The built-in
theme has three accents:

<ExampleCard id="theme-traits" :example="data.examples['theme-traits']" />

- `critical`: a thicker red stroke.
- `deprecated`: a dashed stroke.
- `externally-visible`: a teal stroke.

These accents are resolved after the base type style: type first, then traits.
They never change a node's size or position. A declared theme merges its own
accents over the base with `traits: { ... }`.

## Scene Graph and accessibility

A Scene object carries a renderer id such as `node:api` and, separately, a
semantic id such as `api`. The SVG backend emits:

```html
<rect data-semantic-id="api" role="img" aria-label="Order API" ... />
```

The top-level SVG also has `<title>`, `<desc>`, `role="img"` and an
`aria-label` taken from the graph title. Labels and attributes are XML-escaped
before they reach the document. Theme-provided paint values go through the
same escaping, so a theme cannot inject an attribute or a script.

The Scene is also the unit of incremental rendering. Unchanged objects keep
their identity across updates; a patch lists added, updated and removed scene
ids. The SVG backend still serializes the whole Scene on every render; see
[Incremental sessions](/examples/incremental).

## Validation

Invalid theme values do not break Draft editing. The field is reported as
`W_THEME_INVALID` and ignored, and the rest of the theme still applies. Strict
raises the same code to an error, so the document becomes invalid. Duplicate
names and the reserved names `default` / `blueprint` are `E_DUPLICATE_THEME`
errors. See the [compiler page](/examples/compiler) for examples.

## What is not implemented

The V1.3 theme is paint-only. Geometry tokens such as `fontSize`, node sizing
and spacing are rejected; font size, spacing and padding are still on the
[roadmap](/roadmap). A theme cannot be selected per view, cannot be loaded from
an npm extension, and cannot introduce components or slots.

Components and slots, Canvas and HTML backends, export to PNG/PDF, and
keyboard navigation are still deferred. The built-in themes and the SVG
backend are the production path in V1.

## What to try

Open [Declare a theme in the Playground](/playground?example=theme-custom) and:

1. Change `Paper`'s background. The canvas changes; the Layout tab does not.
2. Switch Theme between `auto`, `Night` and `blueprint`. The layout stays; the
   paint changes.
3. Add a third theme with `extends: "Night"`. It joins the Theme control as
   soon as the text is valid.
4. Remove a fill and watch the base type style show through.
5. Rename a theme and keep the selection. The session reports `no-theme` until
   the name exists again.
6. Set `fontSize: 20` and open Strict. Draft warns and ignores it; Strict
   rejects the document.
7. Add `<` to a color and inspect the SVG. The value is escaped.
