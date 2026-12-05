# Incremental parsing and compilation · V1.1 specification

- Version: 0.1
- Status: Accepted (implemented in `packages/language` and `packages/compiler`)
- Corresponding RFC: [0004 compiler architecture](../rfc/0004-compiler.md)
- Related: [V1.1 syntax tree specification](syntax-tree.md), [V1.1 text projection specification](text-projection.md), [V1.1 incremental view and layout specification](incremental-view-layout.md)

## 1. Purpose

The V1 compiler is a pure function: every check, edit and render starts from a fresh parse and a fresh semantic resolve. An editor needs a different shape:

```txt
previous text + text change
          │
          ▼
incremental parse   reuse unchanged statements
          │
          ▼
incremental compile reuse unchanged semantics
          │
          ▼
same result as a full compile
```

The incremental session is the foundation for an LSP, an MCP server and an interactive editor. It is not a different compiler: it is a bounded, conservative reuse layer in front of the existing pipeline.

The hard invariant is:

> For every update, the incremental result is byte-for-byte and field-for-field equal to parsing and compiling the final text from scratch. When that cannot be proven, the session falls back to a full operation.

## 2. Text changes and syntax units

A change is one contiguous replacement:

```ts
interface TextChange {
  start: number; // inclusive UTF-16 code-unit offset
  end: number; // exclusive
  newText: string;
}
```

Multiple edits are applied by calling the session repeatedly. Offsets use the same convention as `SourceSpan`; they are not byte offsets.

A **syntax unit** is one top-level statement in the graph block, together with its leading comments and indentation. A group is one unit; its body is re-parsed as part of that unit. Units partition the body except for the text owned by the closing `}` token.

The parser records:

- the statement and its AST/CST node;
- the first and last token index;
- the first token's leading-trivia start and the last token's end;
- the block child range for the statement and its trailing separators.

## 3. Parser API

```ts
import { IncrementalParser } from "@drawdown/language";

const parser = new IncrementalParser(source, "diagram.draw");

const update = parser.update({
  start: 42,
  end: 49,
  newText: "Orders",
});

update.stats.mode; // "incremental" | "full"
update.stats.reusedStatements;
update.stats.reparsedStatements;

parser.text; // current text
parser.result; // current ParseResult
```

`setText(next)` computes one minimal change from the common prefix and suffix and delegates to `update`.

An invalid range throws `RangeError` and leaves the session untouched.

## 4. Incremental parsing

### 4.1 Window selection

For a body edit:

1. Find every top-level unit whose text range overlaps the change.
2. Expand the window by one unit on each side, so a change that merges, splits or re-comments a statement can re-synchronise with its neighbours.
3. Start the window at the first unit's leading-trivia start and end it at the last unit's last-token end. If the window reaches the last unit, extend it to the closing brace's token start so trailing comments and whitespace stay owned by the fresh `}` token.

Insertions at the closing brace are treated as an append to the last unit.

### 4.2 Slice parse

The V1.1 session still lexes the whole document on each update; incremental lexing is deferred. It then:

1. Slices the fresh token stream to the window boundaries.
2. Appends a synthetic zero-length EOF token.
3. Calls `parseStatementSlice`, which runs the existing statement parser without a graph wrapper.
4. Rejects the result if the slice reports diagnostics, leaves tokens unconsumed, or overflows the window.

### 4.3 Tree splice

The new CST is assembled from:

- old block children before the window;
- the fresh slice elements;
- old block children after the window;
- the fresh closing `}` and EOF tokens.

Old nodes are **rebased**: their leaves are matched in order against the fresh token stream, including the exact leading-trivia text, and their spans are recomputed from the fresh tokens. Fresh slice elements are inserted as-is. The complete tree is then checked with `printCst` and `verifyCst`; failure falls back to a full parse.

The AST is assembled from the old statements before the window, the fresh slice statements, and the old statements after the window shifted by the change delta. All nested spans, qualified names, meta clauses and property blocks are shifted recursively. `graph` and `document` spans are rebuilt from the final CST.

### 4.4 Fallback

The incremental path is abandoned when any of the following is true:

- the previous parse had lexer/parser diagnostics;
- the document has no graph or the graph block is not closed;
- the change is outside the graph body (header, footer or closing brace token);
- no top-level unit overlaps the change;
- a token boundary does not align with the window;
- the fresh lexer reports diagnostics;
- the slice reports diagnostics or leaves tokens unconsumed;
- the CST self-check or token rebase fails;
- the fresh units cannot be aligned with the AST.

A fallback is normal and expected. It returns the same `ParseResult` as `parse(text)` with `stats.mode === "full"`.

## 5. Compiler API

```ts
import { CompilerSession } from "@drawdown/compiler";

const session = new CompilerSession(source, {
  path: "diagram.draw",
  strict: false,
});

const update = session.update({
  start: 42,
  end: 49,
  newText: "Orders",
});

update.stats.mode; // "cached" | "patched" | "assembled" | "full"
update.stats.reusedStatements;
update.stats.patchedStatements;
update.stats.assembledStatements;
update.stats.syntax; // parser stats
```

`CompilerSession` owns an `IncrementalParser`. Options are fixed for the lifetime of the session; create a new session when `strict`, `registry`, `documentId` or `path` changes.

## 6. Compiler modes

| Mode        | Preconditions                                                                                                                          | Work                                                                                                 |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `cached`    | previous and current parses have no lexer/parser diagnostics; semantic unit keys are unchanged; every existing span can be remapped    | reuse `state`, `draft`, views, themes and imports; remap source map and diagnostics                  |
| `patched`   | previous state is valid; previous parse and resolver diagnostics are empty; current parse diagnostics are empty; topology is unchanged | clone the draft, replace changed elements/relationships, rebuild annotations, validate               |
| `assembled` | valid clean previous document; clean parse; a non-empty reuse plan from the resolution graph                                           | rebuild declarations, draft and validation; reuse clean endpoint resolutions; re-resolve dirty sites |
| `full`      | anything else                                                                                                                          | run the complete resolve + validate pipeline on the incrementally parsed AST                         |

`assembledStatements` counts the units the assembly plan did not reuse (new or changed declarations, dirty sites); `reusedStatements` is the rest. The other modes report zero for it.

### 6.1 Topology key

The topology key captures only identity and structure:

- unit path and order;
- node, group and edge kind;
- alias and explicit `id`;
- group nesting;
- edge operator and endpoint text;
- chain endpoints and links;
- view, theme and import declarations (treated as full-value units in V1.1).

Labels, types, traits, properties, metadata and comments are **not** in the topology key. They are the fields the `patched` mode can change in place.

### 6.2 Span safety

Before reusing any previous source map or diagnostic, the session checks every known span:

- a span strictly before or after the change is safe;
- a span that fully covers a replacement is safe;
- a span partially inside a replacement is unsafe;
- in `cached` mode a span that merely touches the change boundary is also unsafe, because parser recovery can extend a span without changing the semantic AST;
- in `patched` mode spans of changed statements are rebuilt from the new AST, so the check applies to the unchanged spans only.

This is deliberately conservative. Replacing an entire statement, or replacing the whole file to normalise line endings, falls back to `full` even when the semantic AST happens to be unchanged.

### 6.3 Local patching

In `patched` mode the session:

1. Clones the previous draft's element and relationship maps.
2. Rebuilds changed node/group elements from the new AST and the old parent link.
3. Rebuilds changed edge relationships from the new label, traits and properties; ends and ids stay unchanged because topology is stable.
4. Rebuilds annotations in declaration order, preserving `~ann:<target>#<index>` ids.
5. Runs the full `validateDraft` on the patched draft.
6. Remaps `locations`, `references` and validation spans through the change.

Only node/group/edge field changes are patched. View, theme and import changes, alias changes, endpoint changes, operator changes and explicit-id changes all invalidate topology; they are handed to `assembled`, which falls back to `full` when the graph cannot prove reuse. See the [dependency graph specification](dependency-graph.md).

## 7. Equivalence and diagnostics

The public result of every mode is an ordinary `CompileResult`:

- `state` and its diagnostics;
- AST and CST;
- source file and line starts;
- source map (`locations`, `references`);
- views, themes and imports.

The test suite compares every field against `compile(finalText)` after each update, including diagnostics spans and ordering. Parser updates are similarly compared against `parse(finalText)` for `ast`, `cst`, `tokens` and `diagnostics`.

The diagnostics order remains the V1 order:

```txt
lexer diagnostics
parser diagnostics
resolver diagnostics (declarations, then edges)
validator diagnostics
```

`cached` preserves the previous semantic diagnostic order and remaps spans. `patched` has no resolver diagnostics and runs validation freshly. `full` uses the normal pipeline.

## 8. Limits

V1.1 intentionally stops at a conservative boundary:

- lexing is still whole-document;
- parse windows are top-level statements, not nested statement lists;
- declarations, the draft and validation are rebuilt; only endpoint resolution is reused;
- `cached` and `patched` require a clean syntax parse; semantic diagnostics may still exist in `cached` mode;
- `patched` requires a previously valid, diagnostic-free document;
- annotations are rebuilt rather than patched incrementally;
- rendering has no incremental path; View projection and layout reuse are specified in [incremental-view-layout.md](incremental-view-layout.md);
- a session is synchronous and not safe for concurrent callers.

The next steps are incremental lexing and nested syntax windows; stable layout repositioning landed in V1.7 and declarative extension loading in V1.8. The declaration → edge resolution graph and structural dirty-region assembly are specified in [dependency-graph.md](dependency-graph.md); incremental View, Layout and Scene reuse are specified in [incremental-view-layout.md](incremental-view-layout.md) and [incremental-rendering.md](incremental-rendering.md).

## 9. Tests and metrics

The quality bar is equivalence, not speed:

- scripted edits on every example, including CRLF, BOM, astral characters, comments, semicolons and malformed input;
- deterministic fuzz edit sequences comparing every parser and compiler field with a full run;
- explicit assertions that `incremental`, `cached`, `patched` and `assembled` modes are actually exercised;
- structural edits compare every assembled field with a full compile and fall back when reuse is unsafe;
- existing formatter idempotence, CST replay and golden SVG tests remain unchanged.

No test asserts wall-clock duration; timing is an optimisation concern, while equivalence is a correctness requirement.
