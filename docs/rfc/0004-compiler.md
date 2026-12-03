# RFC 0004 · Compiler architecture

- Status: Accepted (V1 is implemented as a multi-pass synchronous compiler)
- Stage: fourth stage of the design conversation
- Corresponding decisions: C-001 … C-014
- Implementation: `packages/language/src/*`, `packages/compiler/src/*`

## 1. Compilation pipeline

```
Source Text
   │  lexer + parser
   ▼
CST / AST ──────────────── keeps spans, comments, error recovery
   │  symbol resolution
   ▼
Draft IR ───────────────── unresolved references allowed
   │  validation
   ▼
Semantic Document ──────── guaranteed complete in Strict Mode
   │  view projection
   ▼
Layout Graph ───────────── separate from the Semantic IR
   │  layout engine
   ▼
Geometry ───────────────── coordinates, sizes, paths
   │  scene build
   ▼
Scene Graph ────────────── renderer-independent
   │  svg backend
   ▼
SVG
```

The five-layer architecture shows up in the compilation flow as three boundaries: **the semantic layer contains no coordinates; the layout layer knows nothing about business semantics; the rendering layer must not reinterpret the model**.

## 2. Three-layer data structures

| Layer    | Responsibility                                        | Enters IR |
| -------- | ----------------------------------------------------- | --------- |
| CST      | Raw tokens, trivia, comments, exact spans             | No        |
| AST      | Syntactic structure, typed nodes                      | No        |
| Typed IR | Stable IDs, resolved references, semantic constraints | Yes       |

V1.1 trade-offs:

- The parser now builds a **lossless CST** alongside the AST: every token, comment, whitespace run and span is kept, and `printCst(parse(x).cst) === x` (decision C-015).
- Semantic analysis still runs on the AST; the CST is the syntax-fidelity layer, not the semantic source.
- Text projection (“change one node and leave every other byte alone”) is implemented for structural operations (C-016). Incremental parsing and compilation landed as conservative sessions in V1.1 (C-008, C-009); see the [incremental specification](../spec/incremental.md).

## 3. Multi-pass symbol resolution

V1 compilation order:

1. **Parse**: produce the AST + syntax diagnostics, recovering by synchronizing at the error point.
2. **Declare**: walk the AST recursively and build a symbol table for each scope; nodes, groups, and named relationships are each registered.
3. **Resolve**: process edges in source order; resolve ends, paths, and implicit nodes.
4. **Build Draft**: turn the symbol tables and relationship lists into a Draft IR.
5. **Validate**: IDs, references, containment, relationship ends, type capabilities.
6. **Promote**: when all references resolve and there are no errors, Draft → Semantic Document.

Why multiple passes instead of generating while parsing:

- declarations can appear after use;
- implicit nodes need to be merged with later declarations;
- duplicate declarations and duplicate IDs can only be determined from the global symbol table.

### Resolution order

Single-name references:

1. the current scope
2. each parent scope in turn
3. not found → create an implicit node in the current scope

Dotted references:

1. look up by path from the root scope
2. look up by path from the current scope
3. not found → Draft keeps the unresolved reference (an error in Strict Mode)

## 4. Type system and Schema Registry

- Type references: `prefix:name`; no prefix defaults to `graph:`; the dotted form `cloud.aws.lambda` normalizes to `cloud:aws.lambda`.
- Types are registered through `TypeDefinition`: parent type, capabilities (container / connectable / labelable / …), default shape, property schema.
- Traits are registered through `TraitDefinition`; a Trait can affect validation and the Theme, but does not change the primary type.
- Property validation reuses a JSON Schema 2020-12 subset declared on the Type or Trait; Draft reports warnings and Strict reports errors. See the [property schema specification](../spec/property-schema.md).

The capability model lets the compiler answer:

- can this type act as a container?
- can this type appear as a relationship end?
- what shape does this type render as by default?

## 5. Diagnostics

Diagnostics are a first-class capability, not thrown exceptions:

```ts
interface Diagnostic {
  code: DiagnosticCode; // stable error code; editors and agents match on it
  severity: "error" | "warning" | "info";
  message: string;
  span?: SourceSpan;
  path?: string;
  related?: RelatedInformation[];
}
```

Design points:

- Error codes are stable; messages are mutable.
- Draft / Strict share the same set of diagnostics and only change the severity.
- Unclosed blocks, missing ends, and similar cases should be recovered and continued where possible, rather than aborting the whole file.
- In Draft, unresolved references are warnings, and placeholder/unresolved nodes are produced.

## 6. Incremental parsing and compilation

Goal: editing one node recomputes only the affected syntax and semantics.

V1.1 implements a conservative session layer in front of the existing pure-function pipeline:

1. **Incremental parsing** (`IncrementalParser`): re-lex the whole document, then re-parse only the smallest window of top-level statements that overlaps the edit. Unchanged statements are spliced back with fresh tokens and recursively shifted spans; a full parse is used whenever the window cannot be proven safe.
2. **Incremental compilation** (`CompilerSession`): reuse the previous semantic result when the syntax is clean and the semantic AST is unchanged (`cached`), patch topology-stable declarations and relationships and revalidate (`patched`), assemble structural edits from a session-only resolution graph (`assembled`), or run the full resolve (`full`).
3. **Resolution graph**: every edge/chain site records the lookup probes, resolved endpoints and implicit nodes it produced. A structural edit rebuilds the declaration table, validates the old probes against it, and re-resolves only sites whose inputs changed. Declarations, the draft, the source map and validation are still rebuilt; views, themes and layout remain whole-model. Any resolver diagnostic or unsupported change falls back to `full`.

Properties that must hold:

> The result of every incremental path must be equivalent to a full parse and a full compile, including AST, CST, tokens, diagnostics, source map, views, themes and imports.

Lezer was evaluated and is not adopted in this round: the hand-written parser owns the lossless CST and trivia contracts, while a generated grammar would add a build step and a different position model without covering the byte-exact replay requirement. The rejection is recorded in decision C-008; it should be revisited if the grammar grows substantially.

The test suite compares every incremental result with a full run after each update, including deterministic fuzz sequences. See the [incremental specification](../spec/incremental.md) and the [dependency graph specification](../spec/dependency-graph.md).

## 7. Bidirectional editing and the operation protocol

Text and canvas must not own two sets of truth. Design principles:

- The single source of truth is the Semantic Document.
- Text editing and canvas dragging both produce **Semantic Operations**.
- Operations carry `baseRevision`; conflicts must be returned explicitly and must never be half-written.
- A text patch is a projection of the result of operations, not a substitute for them.

V1 implements in-memory `applyOperations` (`packages/operations`) and a first text projection layer (`packages/patch`): structural operations are diffed, rewritten as local statement edits, and verified by recompiling the text. See the [text projection specification](../spec/text-projection.md).

## 8. Language service and AI interfaces

Long-term goals:

- LSP: completion, go to definition, rename, formatting, diagnostics.
- Agent API: Schema Discovery, semantic queries, structured patches, diffs.
- Both share the same Compiler Service and do not maintain two sets of logic.

V1 already provides:

- `compile()`: text → state + IR + diagnostics + views.
- `drawdown schema --json`: capability manifest.
- `drawdown ir <file>`: IR JSON.
- `applyOperations()`: in-memory semantic operations.
- `IncrementalParser` / `CompilerSession`: text-change-driven parse and compile sessions with a full fallback.

The LSP and MCP server are Deferred.

## 9. Engineering and testing

The monorepo splits packages by rate of evolution:

| Package                        | Rate of evolution                 |
| ------------------------------ | --------------------------------- |
| `core`                         | Slowest (the IR should be stable) |
| `language`                     | Medium (the grammar may change)   |
| `schema`                       | Fast (plugin ecosystem)           |
| `compiler`                     | Medium                            |
| `view` / `layout` / `renderer` | Replaceable                       |
| `operations` / `cli`           | Fast                              |
| `patch`                        | Fast (projection adapter)         |

Test suites:

| Type       | Focus                                           |
| ---------- | ----------------------------------------------- |
| Grammar    | Valid syntax, error recovery, truncated input   |
| AST        | Whether the structure matches expectations      |
| Semantic   | References, types, containment, constraints     |
| Formatter  | Idempotence, comment preservation               |
| Visual     | Layout determinism, SVG structure               |
| Operations | Operation results, Revision, conflicts          |
| Projection | Local edits, recompile equality, atomic failure |
| CLI        | Exit codes, output contract                     |

Three property tests are hard requirements:

1. Incremental compile ≡ full compile (V1.1, implemented)
2. `format(format(x)) === format(x)`
3. A Source Edit must not break unrelated content (V1.1)

## 10. Implementation status

| Item                                           | Status                                                    |
| ---------------------------------------------- | --------------------------------------------------------- |
| Parse / Declare / Resolve / Validate / Promote | Implemented                                               |
| Error recovery and Draft/Strict                | Implemented                                               |
| Type and Trait Registry                        | Implemented (property schema validation)                  |
| Diagnostic codes and format                    | Implemented                                               |
| Lossless CST                                   | Implemented                                               |
| Text projection (add/update/remove + edges)    | Implemented (`packages/patch`)                            |
| Text projection (move/annotate/chain rewrite)  | Deferred                                                  |
| Incremental parsing                            | Implemented (`IncrementalParser`)                         |
| Incremental compilation                        | Implemented (`cached` / `patched` / `assembled` / `full`) |
| Resolution graph and dirty-region assembly     | Implemented (session-only; views remain whole-model)      |
| LSP / MCP server                               | Deferred                                                  |
| Semantic operations + Revision                 | Implemented (in-memory layer)                             |
