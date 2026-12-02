# Drawdown syntax tree · V1.1 specification

- Version: 0.1
- Status: Accepted (implemented in `packages/language`)
- Corresponding RFC: [0004 compiler architecture](../rfc/0004-compiler.md)
- Grammar: [V1 grammar specification](grammar.md)

The lossless syntax tree (CST) is the syntax-fidelity layer of the Drawdown frontend. It keeps every token, comment, whitespace run and span so that the source text can be reconstructed byte for byte.

## 1. Purpose

The frontend produces three related structures:

```txt
Source text
   │ lex + parse
   ├── CST   every token and trivia item; byte-exact
   ├── AST   semantic syntax used by the compiler
   ▼
Typed IR
```

- The **CST** answers “what exactly was written, and where?”.
- The **AST** answers “what syntactic structure does it have?”.
- The **Typed IR** answers “what does it mean?”.

The CST is not a second semantic truth. The compiler still reads the AST; the CST guarantees source fidelity and gives future text edits exact statement, clause and trivia boundaries.

## 2. Shape

A CST node covers a contiguous run of token leaves:

```ts
interface CstNode {
  kind: CstKind;
  span: SourceSpan;
  children: (CstNode | Token)[];
}
```

Leaves are the lexer `Token` objects. Trivia stay attached to the following token's `leadingTrivia`, so each leaf contributes its trivia and then its token text. No token data is duplicated.

```txt
document
└─ graph
   ├─ "graph" token
   └─ block
      ├─ "{" token
      ├─ edge
      │  ├─ qualifiedName → "a"
      │  ├─ "->" token
      │  └─ qualifiedName → "b"
      └─ "}" token
```

The document root also contains the EOF token; trailing comments and whitespace live in the EOF token's `leadingTrivia`.

## 3. Node kinds

| Kind             | Covers                                  | Children                                                   |
| ---------------- | --------------------------------------- | ---------------------------------------------------------- |
| `document`       | the whole file                          | graph, trailing tokens, EOF                                |
| `graph`          | `graph "Name" { … }`                    | `graph` token, optional name token, `block`                |
| `block`          | a graph or group body                   | `{`, statement nodes, `;`, `}`                             |
| `node`           | a node declaration or bare alias        | alias, `:`, type, label, trait/meta/property nodes         |
| `group`          | `alias: group "Label" @meta { … }`      | alias, `:`, `group`, label, meta nodes, `block`            |
| `edge`           | an edge or named edge                   | alias/`=`, endpoints, operator, label, meta/property nodes |
| `chain`          | a chained expression                    | first endpoint, one or more `chainLink` nodes              |
| `chainLink`      | one link of a chain                     | operator and target `qualifiedName`                        |
| `view` / `theme` | a view or theme declaration             | keyword, name, `propertyBlock`                             |
| `import`         | an import declaration                   | keyword, path token                                        |
| `qualifiedName`  | a name or type path                     | identifiers and `.` tokens                                 |
| `traitClause`    | `with a, b`                             | `with`, identifiers, `,`                                   |
| `metaClause`     | `@name(value)`                          | `@`, name, `(`, `value`, `)`                               |
| `propertyBlock`  | `{ key: value … }`                      | `{`, `property` nodes, separators, `}`                     |
| `property`       | a property-block entry or object member | key, `:`, `value`                                          |
| `value`          | any value                               | a scalar token, or `arrayValue` / `objectValue`            |
| `arrayValue`     | `[ … ]`                                 | `[`, `value` nodes, `,`, `]`                               |
| `objectValue`    | `{ … }`                                 | `{`, `property` nodes, `,`, `}`                            |

Separators are kept where they syntactically belong:

- a statement's `;` is a child of `block`, because the statement node ends before the separator;
- separators between properties or object members belong to the enclosing `propertyBlock` / `objectValue`;
- commas inside a trait clause belong to the `traitClause` node.

## 4. Invariants

1. **Byte-exact replay.** `printCst(cst) === source.text` for every input, including empty files, BOM, CRLF, comments and malformed documents.
2. **Token completeness.** `tokensOf(cst)` equals the lexer token stream: every token once, in source order, with one EOF token at the end.
3. **Complete partition.** For every token leaf, its leading trivia and its text occupy the next source range. There are no gaps and no overlaps.
4. **Span nesting.** A node's span is the extent of its first and last token leaves; every child span lies inside its parent span. Leading trivia is excluded from `span`.
5. **Recovery safety.** A failed construct may have no dedicated node, but none of its tokens may be lost; they stay under the enclosing node.

The parser is allowed to recover from syntax errors without producing a node for the malformed statement. The tree still covers the file; diagnostics describe what was wrong.

## 5. API

```ts
import {
  isCstNode,
  parse,
  printCst,
  tokensOf,
  verifyCst,
} from "@drawdown/language";

const result = parse(source);

printCst(result.cst); // reproduces source.text
tokensOf(result.cst); // every token leaf, in order
isCstNode(node); // narrows a CstElement to a CstNode
verifyCst(result.cst, source.text); // [] means all invariants hold
```

`compile()` exposes the same tree as `cst`, next to `ast` and `source`. `verifyCst` is a debugging and test helper; it returns a list of problems and is not run by `parse()`.

For long-lived editor sessions, `IncrementalParser` re-parses only a top-level statement window and rebases the remaining nodes against a fresh token stream. It returns the same `ParseResult` as a full parse and falls back to `parse` when reuse cannot be proven safe; see the [incremental specification](incremental.md).

## 6. Error recovery

The CST remains lossless even when parsing recovers. For example:

```draw
graph {
  backend: group "Backend" {
    api: service "API"
```

The file has no closing braces; the parser reports `E_UNCLOSED_BLOCK` and still produces a tree whose tokens cover every character. The group and node that did parse keep their structure; the missing `}` is simply absent.

A statement that fails before producing an AST statement may not get a statement node. Its tokens remain as children of the enclosing block, so replay and token completeness still hold.

## 7. Spans and trivia

- Offsets are UTF-16 code-unit indices into the source text, the same convention as `SourceSpan`.
- `CstNode.span` is the token extent: first token start to last token end. It excludes the first token's leading trivia.
- A comment written before a statement belongs to the first token of that statement. It is inside the statement node's leaves, but outside its `span.start`.
- Comments and whitespace at the end of the file belong to the EOF token and therefore to the `document` node.
- Text projection uses exactly this calculation: a statement is removed from the first token's leading-trivia start, so the indentation and comments before it are removed with it. See the [text projection specification](text-projection.md).

## 8. Relationship to AST and IR

- The AST remains the input of symbol resolution and validation. The CST does not change diagnostics, IR or rendering.
- The formatter still produces canonical output; it does not use the CST to preserve layout.
- The next layer builds on this tree: the [text projection specification](text-projection.md) uses a compiler source map and the CST to replace only the target statement, keep unmodified bytes and comments, then recompile and compare the IR. Text projection is **not** part of this specification; this document stops at syntax fidelity.
- The [incremental specification](incremental.md) defines how `IncrementalParser` reuses whole statement units while keeping the same CST invariants and a safe full-parse fallback.

## 9. Testing

The implementation is covered by:

- round-trip tests over the examples and benchmark corpus;
- round-trip tests for empty, one-line and malformed input;
- token completeness against the lexer stream;
- AST/CST statement span parity;
- a negative test proving `verifyCst` rejects a tree that loses source;
- incremental parser equivalence and CST replay tests (see the [incremental specification](incremental.md)).
