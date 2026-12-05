# drawdown

**Express ideas. Draw structures.**

Drawdown is a semantic diagram description language for humans and AI. Describe structures in text, express semantics in a model, and let the engine handle layout and visuals.

> Not another Mermaid. Text is only the entry point; the Typed IR is the core asset; a diagram is one projection of the semantic model.

**Status: v0.1 · experimental.** The language, IR, compiler and SVG vertical slice already run; structural semantic operations can be projected back to text, vocabulary property schemas validate typed data, named views can select and regroup a model without changing the IR, view-level constraints (same-layer alignment, within-layer order, cross-axis pinning) steer the layered layout, declared themes control paint and can opt into geometry tokens for font size, spacing and node sizing, incremental sessions cover parsing, compilation, View projection, layout and Scene rendering; semantic containers lay out as compound blocks, so nested containers no longer overlap; an opt-in stable layout keeps surviving blocks in their layer and order between edits; declarative extension manifests compose third-party vocabularies and themes into the same compiler without changing it. The interactive runtime is still being designed.

![Order System](examples/expected/order-system.svg)

## Why

Mermaid's problem is not that its syntax is too long; it is that its structure is mixed:

- Every diagram type has its own small language, and they are incompatible with each other;
- Semantics, layout, style and render directives live on the same layer;
- Extending it means endlessly adding keywords and symbols;
- AI can only rewrite a whole block of text, with no stable object identity.

Drawdown answers with layers:

```
Model      what exists and how it relates
  ↓
View       what to select and how to organize it
  ↓
Layout     where it goes, how big it is, how it connects
  ↓
Theme      how semantics become visuals
  ↓
Renderer   SVG / Canvas / HTML
```

Change the theme without changing the structure; change the layout without changing the relationships; AI edits semantics, not coordinates.

## Quick start

Requires Node.js `^24.11` or `>=26` (TypeScript runs natively) and pnpm.

```bash
pnpm install

# compile to SVG
pnpm exec drawdown build examples/order-system.draw --out examples/out/order-system.svg

# compile a named view
pnpm exec drawdown build examples/architecture.draw --view Architecture --out examples/out/architecture.svg

# render with a built-in or declared theme
pnpm exec drawdown build examples/order-system.draw --theme blueprint --out examples/out/order-system.svg

# icons: preload an Iconify JSON pack, or use the optional extension package
pnpm exec drawdown build examples/order-system.draw --icon-pack logos=./packs/logos.json --out out.svg
pnpm exec drawdown build examples/order-system.draw --extension @drawdown/plugin-icons --theme icons --out out.svg

# validate only
pnpm exec drawdown check examples/architecture.draw

# format
pnpm exec drawdown fmt examples/order-system.draw --write

# inspect the Typed IR
pnpm exec drawdown ir examples/order-system.draw

# apply semantic operations to the model and print the projected text
pnpm exec drawdown apply examples/order-system.draw \
  --ops '[{"op":"updateElement","id":"customer","patch":{"name":"Buyer"}}]'

# machine-readable capability manifest (for AI / agents)
pnpm exec drawdown schema
```

A valid `.draw` document:

```draw
graph "Order System" {
  customer: person "Customer"
  web: application "Web App"

  backend: group "Backend" {
    api: service "Order API" with critical {
      runtime: "nodejs"
      memory: 1024
    }
    worker: service "Worker"
    db: database "PostgreSQL"
  }

  customer -> web: "places order"
  web -> backend.api: "POST /orders"
  backend.api -> backend.db: "save"
  backend.api -> backend.worker: "enqueue"
  backend.worker -- backend.db: "reads"
}
```

No coordinates, colors or shapes. The engine decides layout and theme.

## Examples and playground

Every landed feature has a compiled example: [docs/examples](docs/examples/index.md).
The [Playground](docs/playground.md) runs the same compiler, View projection,
layout engine and SVG renderer in the browser, and exposes the IR, Layout,
Scene and incremental session stats. Examples are rendered during the docs
build; invalid examples are intentional and verified by tests.

```bash
pnpm dev          # docs site, including /playground and /examples
pnpm build        # packages (ESM + .d.ts), then the docs site; dead links fail
```

## What works today

- `.draw` → parse → Typed IR → layout → SVG
- lossless CST with a byte-exact round trip (`parse().cst`, `printCst`)
- semantic operations → local text projection (`add` / `update` / `remove` / move / annotate / chain rewrite), verified by recompiling
- incremental sessions: `IncrementalParser` reuses statement windows; `CompilerSession` supports `cached` / `patched` / `assembled` / `full`, with a safe full-compile fallback
- incremental presentation: `PipelineSession` reuses unchanged View items and layout geometry when the geometry key is unchanged (`cached` / `projected` / `relaid` / `full`), with a full-layout fallback
- incremental rendering: `patchScene` reuses unchanged Scene objects by identity and reports added, updated and removed ids plus the final z-order; `PipelineSession` exposes the Scene and its patch, and the SVG output stays byte-identical
- stable repositioning: an opt-in `stability: "stable"` relayout reads a session-only placement snapshot, so a surviving node keeps its layer, its in-layer order and (when its layer survives) its cross-axis offset; movement is reported as kept / moved / added / removed and the cold layout stays the reference
- session-level resolution graph: structural edits reuse clean endpoint resolutions (lookup probes + implicit-creator closure), and `session.graph` answers `dependenciesOf` / `dependentsOf` / `scopeOf`
- compiler source map from object id to declaring statement, and from every endpoint to the object it resolved to
- nodes, groups, relationships, implicit nodes, scoped paths, named relationships
- four relationship operators, traits, types, properties, `@metadata` annotations
- vocabulary property schemas: a JSON Schema 2020-12 subset on types and traits,
  composed across inheritance and traits (Draft warnings, Strict errors)
- Draft / Strict validation modes, error recovery
- named views: multiple `view` blocks, selection by name or id, `include` / `exclude` selectors, flat view-level `groups`, and direction (right / left / up / down)
- view layout constraints: `align` (same layer), `order` (within-layer sequence) and `pin` (cross-axis edge), resolved at compile time, filtered at projection and folded into the geometry key
- compound layout: a semantic container lays out its interior first and participates in its parent as one block; view-level groups stay flat overlays
- built-in `default` / `blueprint` themes and shapes, Scene Graph, accessibility attributes
- node `icon` / `image` content references: Iconify JSON packs, type-level icon
  mapping, square/circle/rounded frames, label position, image fit, sanitized
  SVG glyphs and deterministic unknown/placeholder fallbacks (V1.9)
- declarative `theme` blocks: partial paint overlays, opt-in geometry tokens (font size, spacing, node sizing), inheritance and caller selection (`--theme`)
- declarative extension manifests: `--extension <package>` loads a `drawdown` manifest, composes its vocabularies into the capability registry and its themes into selection, with `apiVersion` / `engines` checks and per-extension transactional loading
- semantic operations + Revision conflict detection (in-memory)
- CLI: `build` / `apply` / `check` / `fmt` / `ir` / `schema`
- ESM package builds: `pnpm -r build` writes JS, declarations and source maps to
  `packages/*/dist` with Vite+ `vp pack` (tsdown), while development, tests and
  the docs site keep running the sources

## What does not work yet

- incremental lexing, LSP, MCP server
- extension auto-discovery, extension sandbox and code extensions (shapes / components / renderers / importers)
- inline label icons (`fa:fa-user` text spans), group icons, per-node icon
  form/position/size overrides, async icon pack loading, Mermaid import
- ViewState, layout overrides, movement bounds and assisted dragging
- component system, Canvas / HTML rendering
- cross-axis row alignment, hard layout constraints, container ports, ELK adapter
- cross-file import and multiple models
- full JSON Schema (`$ref`, composition keywords, formats, defaults)
- Sequence / ER / Timeline and other domain models

See the [roadmap](docs/roadmap.md) for the complete list and the "V1 implementation status" section of each RFC for an honest account of what landed.

## Repository layout

```
packages/
  core/       Typed IR, diagnostics, values, source locations
  icons/      Iconify JSON resolution, allow-list glyph conversion, URL policy, registry
  language/   lexer, parser, AST, CST, formatter, incremental parser session
  schema/     vocabulary, type/capability registry, manifest
  extensions/ manifest loading, vocabulary composition and extension themes
  compiler/   symbol table, resolution, Draft, validation, pipeline, session, resolution graph
  view/       model → view selection and projection
  layout/     layout graph, deterministic compound layered engine, geometry
  theme/      Theme model, built-in themes, declarative paint/geometry specs and selection
  renderer/   Scene Graph, incremental Scene patch, SVG backend
  operations/ semantic operations, Revision, conflicts
  patch/      text projection, local edits, recompile verification
  pipeline/   incremental presentation session: compile → view → layout → scene
  cli/        build / check / fmt / ir / schema
  plugin-icons/ optional extension: basic `drawdown` icon pack and `icons` theme
docs/         design corpus, examples and the VitePress site (English entry: docs/guide/index.md)
examples/     .draw samples, benchmark, golden SVG
test/         syntax, compiler, layout, renderer, operations, CLI tests
```

## Design documents

The documentation site is bilingual. English is the default locale and lives at the site root, with sources in `docs/`; Chinese lives under `/zh/`, with sources in `docs/zh/`. Every page exists in both languages.

- [Documentation guide](docs/guide/index.md)
- [RFC 0001 · Foundations and Architecture](docs/rfc/0001-foundations.md)
- [RFC 0002 · Core Semantic Model](docs/rfc/0002-core-model.md)
- [RFC 0003 · DSL Syntax](docs/rfc/0003-dsl.md)
- [RFC 0004 · Compiler Architecture](docs/rfc/0004-compiler.md)
- [RFC 0005 · View and Layout](docs/rfc/0005-view-layout.md)
- [RFC 0006 · Theme and Rendering](docs/rfc/0006-theme-renderer.md)
- [RFC 0007 · Extensions, AI Protocol and Interaction](docs/rfc/0007-extensions-ai.md)
- [V1 Grammar Specification](docs/spec/grammar.md)
- [V1.1 Syntax Tree Specification](docs/spec/syntax-tree.md)
- [V1.1 Text Projection Specification](docs/spec/text-projection.md)
- [V1.1 Incremental Parsing and Compilation Specification](docs/spec/incremental.md)
- [V1.1 Semantic Dependency Graph Specification](docs/spec/dependency-graph.md)
- [V1.1 Incremental View and Layout Specification](docs/spec/incremental-view-layout.md)
- [V1.1 Property Schema Specification](docs/spec/property-schema.md)
- [V1.2 View Selection and Grouping Specification](docs/spec/view-selection.md)
- [V1.5 Layout Constraints Specification](docs/spec/layout-constraints.md)
- [V1.6 Compound Layout Specification](docs/spec/compound-layout.md)
- [V1.7 Stable Layout Specification](docs/spec/stable-layout.md)
- [V1.8 Declarative Extension Manifest Specification](docs/spec/extension-manifest.md)
- [RFC 0008 · Icons and Media Assets](docs/rfc/0008-icons.md)
- [V1.9 Icon and Image Asset Specification](docs/spec/icon-assets.md)
- [V1.4 Theme DSL Specification](docs/spec/theme-dsl.md)
- [V1 IR Specification](docs/spec/ir.md)
- [Decision Log](docs/decisions.md)
- [Glossary](docs/glossary.md)
- [Chinese documentation](docs/zh/guide/index.md)

## Development

The toolchain is managed by Vite+, with configuration in [`vite.config.ts`](vite.config.ts):

```bash
pnpm check       # vp check (format + lint + type check) then tests
pnpm test        # node --test test
pnpm typecheck   # tsc --noEmit, as a cross-check for tsrs
```

Build the packages and the docs site:

```bash
pnpm build       # packages (ESM + .d.ts), then the static docs site
pnpm -r build    # packages only
pnpm --filter @drawdown/core build -- --watch   # one package in watch mode
```

Automatically fix formatting and fixable lint issues:

```bash
pnpm exec vp check --fix
```

Git commits run `vp staged` through `.vite-hooks/pre-commit`, checking only staged files. Inspect status or skip it temporarily:

```bash
pnpm exec vp hooks status
VP_GIT_HOOKS=0 git commit
```

The documentation site is written and maintained with VitePress:

```bash
pnpm dev         # local preview (http://localhost:5173)
pnpm build       # packages, then the static site into docs/.vitepress/dist
pnpm preview     # preview the build output
```

`pnpm build` renders both locales and fails on dead links. Development, tests and the docs site run the TypeScript sources directly; the package build is for distribution. `vp pack` is Vite+'s bundled tsdown and its configuration is the `pack` block in `vite.config.ts`. Each package keeps `exports` on `src` inside the workspace, while `publishConfig` points `pnpm pack` / `pnpm publish` at the ESM build (and, for the CLI, at the built binary). Publishing uses pnpm: npm ignores `publishConfig`.

## The name

Drawdown (`draw` + `down`): write the idea down, draw the structure out.

## License

[MIT](LICENSE)
