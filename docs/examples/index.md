<script setup>
import { data } from "../.vitepress/examples/examples.data.ts";
</script>

# Examples

Drawdown is easier to understand by reading a document and looking at what
the engine made of it. This section is the executable half of the
documentation: every example below is compiled by the same packages that
serve the CLI, and the rendered SVG is generated during the docs build.

<ExampleGallery :data="data" />

## How to use this section

- **Read one page per layer.** Model, relationships, View and layout, theme
  and rendering, icons and images, compiler diagnostics, operations, incremental
  sessions and
  tooling each have a page.
- **Open in Playground.** Every card links to `/playground?example=<id>`, where
  the source can be edited and the IR, Layout and Scene inspected.
- **Copy the source.** The card source is the exact document that produced the
  diagram; `drawdown build` accepts it as-is.
- **Invalid examples are intentional.** The compiler page includes documents
  that must fail; they are labelled and have expected diagnostic codes.

## Feature map

| Layer           | Capability                                      | Example                                        |
| --------------- | ----------------------------------------------- | ---------------------------------------------- |
| Model           | Built-in types and labels                       | [Model](/examples/model)                       |
| Model           | Groups, nesting and scope                       | [Model](/examples/model)                       |
| Model           | Properties, traits, annotations and explicit id | [Model](/examples/model)                       |
| Relationships   | `->`, `<-`, `<->`, `--`                         | [Relationships](/examples/relationships)       |
| Relationships   | Chains and named relationships                  | [Relationships](/examples/relationships)       |
| View and layout | Projection and direction                        | [View and layout](/examples/views)             |
| View and layout | Layout constraints: align, order and pin        | [View and layout](/examples/views)             |
| View and layout | Compound containers and deterministic layout    | [View and layout](/examples/views)             |
| View and layout | Nested containers and per-scope constraints     | [View and layout](/examples/views)             |
| Theme           | Type-to-shape mapping and trait accents         | [Theme and rendering](/examples/themes)        |
| Theme           | Declared themes, inheritance and selection      | [Theme and rendering](/examples/themes)        |
| Theme           | Geometry tokens: font size, spacing, node size  | [Theme and rendering](/examples/themes)        |
| Icons           | Node icon/image, forms, type icons and fallback | [Icons and images](/examples/icons)            |
| Rendering       | Scene Graph, SVG and accessibility attributes   | [Theme and rendering](/examples/themes)        |
| Compiler        | Valid / invalid / incomplete, Draft / Strict    | [Compiler and diagnostics](/examples/compiler) |
| Compiler        | Error recovery, Typed IR and source map         | [Compiler and diagnostics](/examples/compiler) |
| Compiler        | Typed properties and Draft/Strict validation    | [Compiler and diagnostics](/examples/compiler) |
| Operations      | Semantic operations and local text projection   | [Semantic operations](/examples/operations)    |
| Incremental     | Parser, compiler, presentation and Scene patch  | [Incremental sessions](/examples/incremental)  |
| Tooling         | CLI, formatter, lossless CST and manifest       | [Tooling](/examples/tooling)                   |

## What is not here yet

The examples only show implemented behaviour. Canvas/HTML backends,
per-view themes, cross-file imports and domain models are still on
the [roadmap](/roadmap). They are not faked with screenshots.

## Try it yourself

The [Playground](/playground) runs the compiler in the browser: edit the
source, switch view, direction or theme, toggle Draft/Strict, and inspect the
IR, Layout, Scene and incremental session stats.

```bash
pnpm exec drawdown build examples/order-system.draw --out examples/out/order-system.svg
```

The two reference documents in the repository,
[order-system.draw](https://github.com/litingyes/drawdown/blob/release/examples/order-system.draw)
and
[architecture.draw](https://github.com/litingyes/drawdown/blob/release/examples/architecture.draw),
are also included as gallery examples.
