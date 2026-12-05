# Roadmap

## M0 · Initial vertical slice (done)

Goal: validate the entire “text → semantics → layout → visuals” chain.

- [x] pnpm workspace + 9 initial private packages
- [x] Core IR, diagnostics, value model
- [x] Lexer / Parser / AST / Formatter
- [x] Schema Registry (core / graph vocabularies)
- [x] Multi-pass compiler: symbol table, implicit nodes, Draft/Strict, validation
- [x] View projection
- [x] Deterministic layered layout
- [x] Built-in theme + Scene Graph + SVG
- [x] Semantic operations + Revision
- [x] CLI: build / check / fmt / ir / schema
- [x] Examples, benchmark, golden, tests

Acceptance: `pnpm check` fully green; `drawdown build` renders diagrams for the examples; two renders of the same input are byte-identical.

## M1 · Language and compiler hardening (V1.1)

- [x] Lossless CST (preserving all trivia and spans)
- [x] Semantic Operation → text projection (touching only the target statement)
  - [x] Structural operations: add / update / remove element and standalone relationship
  - [x] `moveElement` and endpoint reference rewriting
  - [x] `annotate` and annotation id/order alignment
  - [x] Chain-link rewriting
- [x] Incremental parsing (top-level statement windows, lossless splice, safe full-parse fallback; Lezer evaluated and not adopted)
- [x] Incremental compiler session (`cached` / `patched` / `assembled` / `full`; conservative full fallback)
- [x] Declaration → edge resolution graph (lookup probes, implicit-creator closure)
- [x] Dirty-region semantic assembly for structural edits (`assembled`; declarations, draft and validation rebuilt)
- [x] View-level dirty projection and incremental layout (geometry-keyed reuse; stable repositioning stays in M2)
- [x] JSON Schema property validation (2020-12 subset; type/trait composition)
- [ ] Cross-file import and multiple models
- [x] View filtering and view-level grouping (named views, selectors, flat view groups)
- [ ] `extend` / `augment` mechanism for repeated declarations
- [ ] Stable ID mapping (across sessions)

## M2 · Layout

- [ ] ELK adapter (freeze the Layout Graph / Intent first, then integrate)
- [x] Layout constraints: direction, alignment, order, pin (V1.5)
- [x] Compound Layout: layout inside containers + connections across containers (V1.6)
- [x] Layout stability: previous layout guides layering, in-layer order and layer offsets (V1.7)
- [ ] ViewState: layout overrides, movement bounds, assisted mode
- [ ] Web Worker execution
- [ ] Layout quality evaluation set (edge crossings, overlaps, stability)

## M3 · Visuals

- [x] Incremental rendering: Scene Patch + stable Scene ID
- [x] Custom Theme DSL takes effect (V1.3)
- [x] Theme geometry tokens (font size, spacing, node size) (V1.4)
- [x] Icon and image assets: node references, type tokens, packs, safe SVG (V1.9)
- [ ] Shape Registry extensions
- [ ] Component / Slot / Asset
- [ ] Canvas and HTML Overlay backends
- [ ] Export API (PNG / PDF / JSON)
- [ ] Keyboard navigation and full accessibility

## M4 · Ecosystem and AI

- [x] Extension manifest loading (declarative), vocabulary and theme provides (V1.8)
- [x] Extension icon pack provides and the optional `@drawdown/plugin-icons` pack (V1.9)
- [ ] Extension auto-discovery and dependency resolution
- [ ] Extension sandbox and permissions
- [ ] MCP server and LSP
- [ ] Interactive runtime: selection, dragging, creating edges
- [ ] ViewState persistence
- [ ] Undo / Redo
- [ ] Multiplayer collaboration (revision conflict handling, CRDT optional)

## Long term

- Sequence / State / ER / Timeline / Chart domain models
- Mermaid / D2 import and export
- Agent evaluation: generation success rate, semantic correctness rate, cost of local edits
- Integration with documentation platforms and design tools

## Quality metrics

| Metric                    | Target                                                                                                         |
| ------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Incremental ≡ full        | Semantics and diagnostics match on every incremental path                                                      |
| Presentation ≡ full       | View and Layout match a full project + layout on every update                                                  |
| Layout reuse safety       | Geometry is reused only when the geometry key is unchanged                                                     |
| No stale presentation     | An invalid document returns no View or Layout                                                                  |
| Scene patch ≡ cold scene  | Every update's Scene equals a cold `buildScene` of the final Layout                                            |
| Scene object identity     | Unchanged Scene objects are returned by identity                                                               |
| View selection ≡ cold     | A selected view equals a cold projection with the same selectors                                               |
| View groups stay visual   | View-level groups never enter the IR or change semantic containment                                            |
| Compound containment      | Sibling frames never overlap; every child stays inside its nearest frame                                       |
| Stable layout locality    | A survivor keeps its layer and in-layer order (constraints excepted); only new blocks and affected layers move |
| Flat layout compatibility | A View without containment groups keeps the V1.5 Layout byte for byte                                          |
| Formatter idempotence     | `format(format(x)) === format(x)`                                                                              |
| CST round-trip            | `printCst(parse(x).cst) === x` for every input                                                                 |
| Render determinism        | Byte-identical for the same input                                                                              |
| Theme paint-only          | A paint-only theme never changes the View, the Layout or geometry                                              |
| Theme geometry isolation  | Only resolved layout geometry changes recompute Layout; labels do not                                          |
| Syntax error recovery     | Truncated input still yields Draft + diagnostics                                                               |
| AI editing                | A single-object change produces only local text changes                                                        |

## Non-goals

- Covering every Mermaid diagram type.
- Inventing a general-purpose layout algorithm of our own.
- Putting style into the semantic Model.
- Using coordinates as the primary editing mechanism for AI.
