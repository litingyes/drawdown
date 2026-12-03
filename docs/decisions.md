# Decision log

Records every design decision for Drawdown. `Status` is the design conclusion; `Implementation` is how far it has landed in the V1 repository.

- **Accepted**: the direction is settled, and V1 implements it accordingly.
- **Proposed**: the direction is sound, not yet implemented or validated.
- **Deferred**: explicitly postponed.
- **Superseded**: replaced by a later decision.

## D · Architecture (Phase 1)

| ID    | Decision                                                                                   | Status   | Implementation                             |
| ----- | ------------------------------------------------------------------------------------------ | -------- | ------------------------------------------ |
| D-001 | Adopt the five-layer Model / View / Layout / Theme / Renderer architecture                 | Accepted | Done (package boundaries)                  |
| D-002 | Unified Document Core + multiple domain models                                             | Accepted | Partial (Graph only)                       |
| D-003 | Graph Model is the first domain model implemented                                          | Accepted | Done                                       |
| D-004 | The text DSL is the human editing entry point, Typed IR is the semantic execution core     | Accepted | Done                                       |
| D-005 | Object identity is separate from display name, with support for stable IDs                 | Accepted | Partial (ID-001 + explicit id persistence) |
| D-006 | Layout is automatic by default, with constraints and manual adjustment opened up gradually | Accepted | Partial (auto only)                        |

## S · DSL syntax (Phase 3)

| ID    | Decision                                                       | Status                                | Implementation                                              |
| ----- | -------------------------------------------------------------- | ------------------------------------- | ----------------------------------------------------------- |
| S-001 | Hybrid Syntax: Expression / Declaration / Composition coexist  | Accepted                              | Done                                                        |
| S-002 | Alias and Label are separate                                   | Accepted                              | Done                                                        |
| S-003 | Implicit node creation is supported                            | Accepted                              | Done                                                        |
| S-004 | Node type declarations are supported                           | Accepted                              | Done                                                        |
| S-005 | Four relationship operators: `->` / `<-` / `<->` / `--`        | Accepted                              | Done                                                        |
| S-006 | Named Relationship is supported                                | Accepted                              | Done                                                        |
| S-007 | Chained shorthand is supported                                 | Accepted                              | Done                                                        |
| S-008 | Nested declarations express Semantic Containment               | Accepted                              | Done                                                        |
| S-009 | Trait is independent of Type and Property                      | Accepted                              | Done                                                        |
| S-010 | JSON-like Property Values                                      | Accepted                              | Partial (no JSON Schema validation)                         |
| S-011 | View / Theme are independent of Model                          | Accepted                              | Partial (View direction takes effect, Theme is parsed only) |
| S-012 | General-purpose expressions and macros                         | Deferred                              | Not introduced                                              |
| S-013 | Syntax for explicitly persisting an ID                         | Accepted (V1 uses the `id:` property) | Done                                                        |
| S-014 | Multi-model, cross-file import syntax                          | Deferred                              | import is parsed only                                       |
| S-015 | View-level Grouping                                            | Deferred                              | Not started                                                 |
| S-016 | Edge declarations accept the same `with` trait clause as nodes | Accepted                              | Done                                                        |

## C · Compiler (Phase 4)

| ID    | Decision                                                                                                                            | Status   | Implementation                                         |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------ |
| C-001 | Compiler mode: Long-lived Language Service                                                                                          | Accepted | Partial (sessions; LSP deferred)                       |
| C-002 | Compilation structure: CST → AST → Typed IR                                                                                         | Accepted | Partial (lossless CST; IR still from AST)              |
| C-003 | Source retention: Source Text + Source Map                                                                                          | Accepted | Done (CST + `compile().locations`)                     |
| C-004 | Semantic resolution: Multi-pass Compiler                                                                                            | Accepted | Done                                                   |
| C-005 | Reference resolution: Scoped Symbol Table                                                                                           | Accepted | Done                                                   |
| C-006 | Error tolerance mode: Draft / Strict                                                                                                | Accepted | Done                                                   |
| C-007 | Property validation: JSON Schema + Semantic Validator                                                                               | Accepted | Partial (no JSON Schema)                               |
| C-008 | Incremental parsing: hand-written statement windows; Lezer evaluated and not adopted                                                | Accepted | Done (`IncrementalParser`)                             |
| C-009 | Dependency updates: semantic dependency graph + probe-validated reuse; structural edits assembled with a conservative full fallback | Accepted | Done (session graph + `assembled`)                     |
| C-010 | Layout: Layout Adapter, forbidden from polluting Semantic IR                                                                        | Accepted | Done (adapter + separate IR)                           |
| C-011 | Edit interface: Transactional Semantic Operations                                                                                   | Accepted | Done (in memory + structural text projection)          |
| C-012 | Editor protocol: LSP Compatibility                                                                                                  | Deferred | Not started                                            |
| C-013 | AI interface: Structured Diagram Operations                                                                                         | Accepted | Done (operations + schema --json)                      |
| C-014 | Test standard: Incremental / Full Compilation Equivalence                                                                           | Accepted | Done (parser/compiler/assembled fuzz + field equality) |
| C-015 | Lossless CST: token leaves keep leading trivia; the parser wraps token ranges into a tree                                           | Accepted | Done (`printCst` round-trip tests)                     |
| C-016 | Text projection = semantic diff + local statement rewrite; recompile and compare the revision; unsupported changes are atomic       | Accepted | Partial (structural operations)                        |
| C-017 | Incremental session: one contiguous change, span-safe reuse, explicit full fallback, never stale results                            | Accepted | Done (`IncrementalParser` + `CompilerSession`)         |
| C-018 | Dirty-region assembly: unit ids from mapped spans, lookup probes, implicit-creator closure; reuse injected into the normal resolver | Accepted | Done (`assembled`)                                     |

## L · View and layout (Phase 5)

| ID    | Decision                                                                                                                                                          | Status   | Implementation                                          |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------- |
| L-001 | View role: Semantic Projection                                                                                                                                    | Accepted | Done                                                    |
| L-002 | Layout model: separate Layout Graph                                                                                                                               | Accepted | Done                                                    |
| L-003 | Theme handling: geometry resolution before Layout, visual rendering after Layout                                                                                  | Accepted | Partial (no theme geometry resolution)                  |
| L-004 | Layout unit: Logical CSS Pixel                                                                                                                                    | Accepted | Done                                                    |
| L-005 | Coordinate system: local coordinates + world coordinates                                                                                                          | Accepted | Partial (world coordinates only)                        |
| L-006 | Default algorithm: Auto Selection                                                                                                                                 | Proposed | Fixed to layered                                        |
| L-007 | Primary algorithm engine: elkjs                                                                                                                                   | Deferred | Built-in engine                                         |
| L-008 | Default flow Layout: ELK Layered                                                                                                                                  | Proposed | Built-in layered                                        |
| L-009 | Constraint system: Hard / Soft / Preferences                                                                                                                      | Deferred | Not started                                             |
| L-010 | Nested Layout: Compound Layout                                                                                                                                    | Accepted | Not started (flat + derived bounding boxes)             |
| L-011 | Port: Semantic Port and Layout Port are separate                                                                                                                  | Deferred | Not started                                             |
| L-012 | Layout stability: Previous Layout + Assisted Mode                                                                                                                 | Deferred | Not started (geometry reuse never moves existing nodes) |
| L-013 | Geometry is separate from Semantic IR                                                                                                                             | Accepted | Done                                                    |
| L-014 | Execution environment: Web Worker                                                                                                                                 | Deferred | CLI runs synchronously                                  |
| L-015 | Layout updates: Revision + Cache + Stale Result Rejection                                                                                                         | Deferred | Not started                                             |
| L-016 | Incremental presentation: per-item projection fingerprints + geometry-keyed layout reuse via a LayoutState snapshot; full fallback; stable repositioning deferred | Accepted | Done (`@drawdown/pipeline`, `reproject`, `relayout`)    |

## T · Theme and rendering (Phase 6)

| ID    | Decision                                                      | Status   | Implementation               |
| ----- | ------------------------------------------------------------- | -------- | ---------------------------- |
| T-001 | Theme role: Semantic Visual Mapping                           | Accepted | Partial (built-in theme)     |
| T-002 | Token System is independent of CSS                            | Accepted | Partial (TS constants)       |
| T-003 | Token categories: Primitive / Semantic / Component / Geometry | Accepted | Partial (built-in values)    |
| T-004 | Style Resolution: deterministic precedence                    | Accepted | Partial (Type + Trait)       |
| T-005 | Geometry / Paint as two independent style sets                | Accepted | Partial                      |
| T-006 | Component Mapping: Semantic Type → Component                  | Accepted | Partial (Shape mapping)      |
| T-007 | Trait Styling: independent, composable rules                  | Accepted | Done                         |
| T-008 | Shape: separate Shape Registry                                | Accepted | Partial (6 built-in shapes)  |
| T-009 | Rich Node: Component Recipe + Slots                           | Deferred | Not started                  |
| T-010 | Visual IR: Renderer-independent Scene Graph                   | Accepted | Done                         |
| T-011 | Renderer: Backend Plugin                                      | Accepted | Partial (single SVG backend) |
| T-012 | V1 Renderer: SVG-first                                        | Accepted | Done                         |
| T-013 | Interactive HTML: HTML Overlay                                | Deferred | Not started                  |
| T-014 | Canvas: a later extension                                     | Deferred | Not started                  |
| T-015 | Asset: separate Asset Registry                                | Deferred | Not started                  |
| T-016 | Accessibility: native Scene Graph support                     | Accepted | Partial (role / aria-label)  |
| T-017 | Export: separate Export API                                   | Accepted | Partial (build → SVG)        |
| T-018 | Incremental Rendering: Scene Patch + Stable Scene ID          | Deferred | Not started                  |

## E · Extensions and AI protocol (Phase 7, added in this round)

| ID    | Decision                                                                                                                                     | Status   | Implementation                                                                 |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------ |
| E-001 | Extension unit = npm package + `drawdown` manifest, without modifying Core syntax                                                            | Proposed | Not started                                                                    |
| E-002 | Extension kinds: vocabulary / theme / shape / component / renderer / layout / importer / exporter                                            | Proposed | Not started                                                                    |
| E-003 | Type namespace `prefix:name`, built-in core / graph, conflicts are registration errors                                                       | Accepted | Done (built-in)                                                                |
| E-004 | The capability registry is injected by the host, the compilation core stays a pure function                                                  | Accepted | Done                                                                           |
| E-005 | Unknown Type / Trait: warning in Draft, error in Strict                                                                                      | Accepted | Done                                                                           |
| E-006 | Manifest version apiVersion + engines; incompatible extensions are skipped with diagnostics                                                  | Proposed | Not started                                                                    |
| E-007 | Semantic Operations are the only mutation entry point for AI / canvas, text is a projection                                                  | Accepted | Partial (in-memory operations + text projection; chain-link rewriting pending) |
| E-008 | Revision content hash + baseRevision, conflicts are structured and never half-written                                                        | Accepted | Done                                                                           |
| E-009 | AI discovery: `drawdown schema --json` + MCP                                                                                                 | Accepted | Partial (CLI manifest)                                                         |
| E-010 | Layout overrides belong to ViewState, they do not enter DSL / IR                                                                             | Proposed | Not started                                                                    |
| E-011 | Interactive editing maps to operations; dragging does not modify semantics                                                                   | Proposed | Not started                                                                    |
| E-012 | Trust boundary: declarative extensions are safe, code extensions are explicitly trusted, SVG is sanitized                                    | Proposed | Not started                                                                    |
| E-013 | Undo/Redo = operation transaction log, shared by text and canvas                                                                             | Proposed | Not started                                                                    |
| E-014 | V1 does not do CRDT, conflicts are exposed as diagnostics                                                                                    | Accepted | Done (conflict diagnostics)                                                    |
| E-015 | Moving an element rewrites its declaration into the target container with an explicit `id:`, and rewrites every endpoint that resolved to it | Accepted | Done                                                                           |
| E-016 | Annotation ids and array order are decided by the text; projection aligns them instead of writing an id                                      | Accepted | Done                                                                           |
| E-017 | A chain statement is split only as far as needed: untouched runs stay chains, a touched or shifting link becomes an edge with an explicit id | Accepted | Done                                                                           |

## V · Repository initialization decisions

| ID    | Decision                                                                                                                                                                                                                | Reason                                                                                                                                                                                                                              |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V-001 | pnpm workspace, 9 private packages, zero runtime dependencies; Node runs TS natively                                                                                                                                    | Avoids a build chain; package boundaries are established first, publishing waits                                                                                                                                                    |
| V-002 | File extension `.draw`; scope `@drawdown/*`                                                                                                                                                                             | Carried over from the conversation candidates; verify before publishing                                                                                                                                                             |
| V-003 | V1 covers the Graph domain only; `graph { }` is an implicit model                                                                                                                                                       | The default path stays minimal                                                                                                                                                                                                      |
| V-004 | ID-001: explicit `id:` wins, otherwise a scope-qualified alias                                                                                                                                                          | Works with zero configuration and preserves explicit identity                                                                                                                                                                       |
| V-005 | TYPE-001: no prefix → `graph:`; `a.b` → `a:b`                                                                                                                                                                           | Accepts both spellings, unifies the IR                                                                                                                                                                                              |
| V-006 | Built-in deterministic layered, no elkjs; freeze LayoutEngine                                                                                                                                                           | Validate the vertical slice first, then swap the engine                                                                                                                                                                             |
| V-007 | Layout overrides belong to a separate ViewState                                                                                                                                                                         | Answers an open question from the conversation                                                                                                                                                                                      |
| V-008 | Relationships must have an ID; single primary Type + Traits; Port does not enter Core                                                                                                                                   | Answers an open question from the conversation                                                                                                                                                                                      |
| V-009 | Initialization does not auto-commit to git                                                                                                                                                                              | Preserves manual review and commit timing                                                                                                                                                                                           |
| V-010 | Tooling unified on Vite+ (`vite-plus`): `vp check` aggregates Oxfmt, Oxlint, tsrs; `vp staged` + `.vite-hooks` handle pre-commit checks                                                                                 | Single config file `vite.config.ts`; `pnpm check` = `vp check && pnpm test`; tsconfig drops `baseUrl` to enable tsrs                                                                                                                |
| V-011 | Enable all landmines rules; built-in Oxlint enables only correctness / suspicious / perf, plus selected rules (`eqeqeq`, `prefer-const`, `no-var`, `no-duplicate-imports`, `consistent-type-imports`, `no-cycle`, etc.) | The whole pedantic / style categories would bring in rules such as `no-magic-numbers` and `import/no-named-export` that conflict with this repository's conventions; `oxc/no-map-spread` is disabled separately for the same reason |
| V-012 | Format the whole repository (including Markdown), `examples/` is frozen                                                                                                                                                 | Golden SVGs are compared byte by byte by tests and cannot be re-wrapped; `.draw` is outside Oxfmt's support range                                                                                                                   |
| V-013 | Bilingual docs site: `docs/` is the English default locale, `docs/zh/` is the Chinese locale; navigation and sidebar are generated from the page manifest in `docs/.vitepress/config.mts`                               | English is the default entry point, Chinese keeps the original design corpus; the page manifest avoids structural drift between the two languages                                                                                   |
| V-014 | A tenth private package, `@drawdown/patch`, owns text projection; `@drawdown/operations` stays core-only                                                                                                                | Text projection is a projection adapter, not a semantic mutation primitive; keeping the dependency direction out of operations avoids pulling the compiler into the in-memory API                                                   |
| V-015 | The resolution graph is session-only: `compile()` does not build it, `CompileResult` does not carry it, and the public query facade is `session.graph`                                                                  | Keeps the pure compile result lean and the incremental machinery out of the IR contract                                                                                                                                             |
| V-016 | An eleventh private package, `@drawdown/pipeline`, owns the presentation session; View and Layout keep layer-local incremental primitives                                                                               | Mirrors `CompilerSession` without inverting the layer dependencies; the compiler stays below View and Layout                                                                                                                        |
