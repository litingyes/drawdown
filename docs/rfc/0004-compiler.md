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
- Text projection (“change one node and leave every other byte alone”) is implemented for structural operations (C-016); `moveElement`, `annotate` and chain-link rewriting are still deferred. Incremental parsing remains Deferred (C-008).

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
- The property validation plan reuses JSON Schema 2020-12; V1 has not wired it up yet, and properties are accepted as `Value`.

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

## 6. Incremental compilation (design, not implemented)

Goal: editing one node recomputes only the affected semantics and layout.

Three-layer design:

1. **Incremental parsing**: re-parse syntax units based on the edited range (Lezer style).
2. **Dependency graph**: element → relationship → view → layout node, with reverse dependencies recorded.
3. **Dirty-region propagation**: recompute only marked nodes; use a Revision Hash to avoid wasted recomputation.

Properties that must hold:

> The semantic result of incremental compilation must be equivalent to a full compile.

V1 does not implement incremental compilation yet; every compile is a full compile. The interfaces (`compile` returning a Revision, the operation protocol carrying baseRevision) are already reserved for incrementality.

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

1. Incremental compile ≡ full compile (V1.1)
2. `format(format(x)) === format(x)`
3. A Source Edit must not break unrelated content (V1.1)

## 10. Implementation status

| Item                                           | Status                                     |
| ---------------------------------------------- | ------------------------------------------ |
| Parse / Declare / Resolve / Validate / Promote | Implemented                                |
| Error recovery and Draft/Strict                | Implemented                                |
| Type and Trait Registry                        | Implemented (property schema not wired up) |
| Diagnostic codes and format                    | Implemented                                |
| Lossless CST                                   | Implemented                                |
| Text projection (add/update/remove + edges)    | Implemented (`packages/patch`)             |
| Text projection (move/annotate/chain rewrite)  | Deferred                                   |
| Incremental compilation                        | Deferred                                   |
| LSP / MCP server                               | Deferred                                   |
| Semantic operations + Revision                 | Implemented (in-memory layer)              |
