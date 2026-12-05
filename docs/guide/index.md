# Documentation guide

Drawdown is a semantic diagram language for humans and AI. This is its design corpus: why it is designed this way, where the boundaries are, what has landed, and what has not.

The documents come from a design conversation on 2026-11-30 (six phases), and were organized into RFCs when the repository was initialized, adding a **seventh phase** the conversation had not yet written down (extension system, AI-native protocol, interactive runtime). The original conversation is not part of the repository; the documents here are the single source of truth.

> Want to get hands-on first? Start with [Get started](/guide/getting-started); for the project as a whole, go back to the [home page](/).

## Examples and Playground

The RFCs and specifications explain why the system is shaped this way. The
[Examples](/examples/) section shows what that looks like in practice: every
landed feature has a document, a rendered SVG and a short explanation. The
[Playground](/playground) runs the compiler in the browser so you can edit the
source and inspect the IR, Layout, Scene and incremental session stats.

## Reading order

| Order | Document                                                                     | Question it answers                                                                      |
| ----- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 1     | [0001 Foundations and architecture](../rfc/0001-foundations.md)              | What is this? Why not another Mermaid? What is the five-layer architecture?              |
| 2     | [0002 Core semantic model](../rfc/0002-core-model.md)                        | What objects exist in the Model? How are ID, Relationship and Containment defined?       |
| 3     | [0003 DSL syntax](../rfc/0003-dsl.md)                                        | How is the text written? Why that way?                                                   |
| 4     | [0004 Compiler](../rfc/0004-compiler.md)                                     | How does text become a Typed IR? How does error recovery work?                           |
| 5     | [0005 View and layout](../rfc/0005-view-layout.md)                           | How does one Model become several diagrams? Where do coordinates come from?              |
| 6     | [0006 Theme and rendering](../rfc/0006-theme-renderer.md)                    | How is semantics mapped to visuals? How are renderer backends decoupled?                 |
| 7     | [0007 Extensions, AI protocol and interaction](../rfc/0007-extensions-ai.md) | How do third parties extend it? How does AI modify things locally and safely?            |
| 8     | [0008 Icons and media assets](../rfc/0008-icons.md)                          | What icon capabilities does Mermaid offer, and what does drawdown keep?                  |
| 8     | [Examples](../examples/index.md)                                             | What does each landed feature look like in practice?                                     |
| 9     | [Playground](../playground.md)                                               | How do I edit a document and inspect what the engine made of it?                         |
| —     | [V1 grammar spec](../spec/grammar.md)                                        | Specification-level grammar, semantics and error recovery                                |
| —     | [V1.1 syntax tree spec](../spec/syntax-tree.md)                              | How does the parser keep every byte, and what is the CST contract?                       |
| —     | [V1.1 text projection spec](../spec/text-projection.md)                      | How do semantic operations become local text edits?                                      |
| —     | [V1.1 incremental parsing and compilation spec](../spec/incremental.md)      | How do edits avoid full parses and recompiles while staying equivalent?                  |
| —     | [V1.1 semantic dependency graph spec](../spec/dependency-graph.md)           | How do structural edits reuse resolution while staying equal to a full compile?          |
| —     | [V1.1 incremental view and layout spec](../spec/incremental-view-layout.md)  | How do edits reuse View items and layout geometry while staying equal to a full render?  |
| —     | [V1.1 incremental scene rendering spec](../spec/incremental-rendering.md)    | How do edits reuse Scene objects and report a patch while staying equal to a cold build? |
| —     | [V1.1 property schema spec](../spec/property-schema.md)                      | How do Types and Traits validate property values without changing the IR?                |
| —     | [V1.2 view selection spec](../spec/view-selection.md)                        | How does one model produce several diagrams without changing the model?                  |
| —     | [V1.4 theme DSL spec](../spec/theme-dsl.md)                                  | How does a document declare paint and geometry without changing the model?               |
| —     | [V1.5 layout constraints spec](../spec/layout-constraints.md)                | How does a view steer alignment, order and pinning without changing the model?           |
| —     | [V1.6 compound layout spec](../spec/compound-layout.md)                      | How do containers lay out their interior and participate in their parent?                |
| —     | [V1.7 stable layout spec](../spec/stable-layout.md)                          | How do edits avoid reshuffling a diagram, and what does the stable path promise?         |
| —     | [V1.8 declarative extension manifest spec](../spec/extension-manifest.md)    | How does a package add types and themes without changing the compiler?                   |
| —     | [V1.9 icon and image asset spec](../spec/icon-assets.md)                     | How do icon/image properties, packs, layout and safe rendering work?                     |
| —     | [V1 IR spec](../spec/ir.md)                                                  | Specification-level data structures, ID rules and invariants                             |
| —     | [Decision log](../decisions.md)                                              | Every decided/deferred decision and its implementation status                            |
| —     | [Glossary](../glossary.md)                                                   | Chinese-English term mapping                                                             |
| —     | [Roadmap](../roadmap.md)                                                     | Delivered, next up, long-term backlog                                                    |

## Documentation status markers

- **Accepted**: the direction is settled; V1 implements it this way.
- **Proposed**: the direction is sound, but has not yet been validated by implementation or evaluation.
- **Deferred**: explicitly postponed, with the reason recorded.
- **Superseded**: replaced by a later decision, kept for history.

Every RFC ends with a “V1 implementation status” section that honestly notes how much has landed and what the gaps are.

## Design in one sentence

> Do not make users describe “how to draw the diagram”; make them describe “what the diagram contains, how the elements relate to each other, and how they want it organized”; Layout is left to the engine, visuals to the Theme, and AI operates on semantics rather than coordinates.

## Maintaining the docs

This site is written and maintained with VitePress; the document sources live under `docs/` in the repository.

- Languages: English is the default locale, sourced from `docs/` and served at the site root; Chinese is sourced from `docs/zh/` and served under `/zh/`. Every page must exist in both languages at the same path.
- Local preview: `pnpm dev`; build check: `pnpm build` (checks for dead links); preview the output: `pnpm preview`.
- Adding a page: create the Markdown file at the same path under both `docs/` and `docs/zh/`; the H1 is the page title. Then register the page in the page manifest in `docs/.vitepress/config.mts`; navigation and sidebar for both locales are generated from it.
- Links: between Markdown files, prefer relative paths and keep the `.md` suffix; inside Chinese pages, root-absolute links must be prefixed with `/zh/`.
- Code blocks: static `.draw` snippets use the `draw` fence tag and render as plain text; interactive examples are Vue components (`<ExampleCard>`, `<ExampleGallery>`) fed by the build-time data loader. TypeScript, JSON and the like use their own language tag.
- Heading anchors are generated by VitePress (headings starting with a digit get a `_` prefix); cross-page references should link to the page itself, so anchors stay consistent between GitHub and the site.
- Both languages are first-class: a content change must update both in the same change, so the Chinese and English versions do not drift.
