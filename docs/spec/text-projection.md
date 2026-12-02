# Text projection · V1.1 specification

- Version: 0.1
- Status: Accepted (structural operations implemented)
- Corresponding RFC: [0007 extensions and AI protocol](../rfc/0007-extensions-ai.md)
- Syntax layer: [V1.1 syntax tree](syntax-tree.md)
- Grammar: [V1 grammar specification](grammar.md)

Text projection is the bridge from the semantic document back to `.draw` source. It takes a set of [semantic operations](../rfc/0007-extensions-ai.md#_2-ai-native-protocol), applies them to the model, and writes only the statements whose meaning changed. The semantic document remains the source of truth; text is a projection of it.

This document defines the V1.1 projection contract. It is implemented by `packages/patch` and exposed through the `drawdown apply` command.

## 1. Guarantees

For every supported operation set:

1. **Semantic equality.** The projected text recompiles to the same semantic document as applying the operations to the original document, after the normalization described in §6 and §7.
2. **Local edits.** Unmodified regions are byte-identical. A single-object element update produces one replacement inside the target statement; an update to an anonymous relationship may also materialize ids on later siblings (§7.2). An addition is one insertion at the target scope anchor; a removal touches the target statement and only the statements that the operation necessarily deletes.
3. **Atomic failure.** `conflict`, `invalid`, `unsupported` and `unverified` return the original text and no edits. A failed projection never leaves a half-written document.
4. **Verification.** The projector recompiles its own output and compares the document revision before returning `applied`.

These guarantees are enforced by tests that reconstruct the text from the reported edits and compare revisions, not by trusting the writer.

## 2. Source map

Projection needs to know which statement declared an object. `compile()` therefore returns a source map next to the AST and CST:

```ts
compile(source) → {
  state,
  ast,
  cst,
  source,
  locations: ReadonlyMap<Id, SourceLocation>,
  references: readonly ReferenceLocation[],
  views,
  themes,
  imports,
}

interface SourceLocation {
  id: Id;
  kind: "element" | "relationship";
  declarationKind: "node" | "group" | "edge" | "chain" | "implicit";
  statementSpan?: SourceSpan; // excluding leading trivia
  span: SourceSpan; // declaration, or first reference for implicit elements
  scope: readonly string[];
  alias: string;
  explicitId?: string;
  parentId?: Id;
  chain?: { linkIndex: number; linkCount: number };
  anonymous?: { base: string; index: number };
}
```

- Elements, including implicit nodes created by an endpoint, have a location.
- Named edges, anonymous edges and individual chain links each have a relationship location.
- `anonymous` records the positional base and index used for `~e:<from>-><to>[#n]` ids.
- A location without `statementSpan` is implicit: it has no statement to edit.

Endpoints are the only way text refers to another object, so the source map records them too:

```ts
interface ReferenceLocation {
  span: SourceSpan; // the endpoint's qualified name, exactly as written
  targetId: Id;
  statementSpan: SourceSpan; // the edge or chain statement that owns it
}
```

A reference is recorded only when it resolved; an unresolved dotted name in Draft mode has no target to point at.

## 3. Pipeline

```txt
text + operations
  → compile(text)                         must be valid
  → applyOperations(document, operations) conflict / invalid returned as-is
  → diff(before, after)
  → plan aliases and scopes for added and moved elements
  → normalize the target document
  → diff(before, normalized)
  → validate that the diff is expressible as text
  → build TextEdit list
  → recompile the patched text
  → align annotation order and ids
  → compare revisions
  → applied / conflict / invalid / unsupported / unverified
```

## 4. Edit model

```ts
interface TextEdit {
  start: number; // UTF-16 offset in the original text
  end: number;
  newText: string;
}
```

- Edits are sorted ascending and never overlap.
- An update replaces the statement's token range; the leading trivia (indent and comments before the statement) is kept.
- A removal starts at the first token's leading trivia and includes a following `;`.
- An insertion happens at the start of the closing brace's leading trivia, so the existing brace keeps its own spacing. Empty and one-line blocks receive the newlines they need.
- New lines use the line ending detected in the source. Inserted indentation is the formatter's two spaces.

## 5. Operation support

| Operation            | V1.1 | Notes                                                                                                                    |
| -------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------ |
| `addElement`         | ✅   | nodes; `graph:group` creates an empty or populated group; parent must be a group or null                                 |
| `updateElement`      | ✅   | type, name, traits, properties; groups support name only                                                                 |
| `removeElement`      | ✅   | declaration plus cascaded relationships; a subtree may be removed as a whole; implicit elements need no declaration edit |
| `addRelationship`    | ✅   | the three built-in edge types; written as an anonymous edge with an explicit `id`                                        |
| `updateRelationship` | ✅   | standalone edges and chain links; directed ↔ bidirectional type changes; role order must stay expressible                |
| `removeRelationship` | ✅   | standalone edges and chain links; a chain is removed as a statement only when every link is removed                      |
| `transaction`        | ✅   | sequential and atomic                                                                                                    |
| `moveElement`        | ✅   | declared, non-group element without children; writes `id:` and rewrites its endpoints                                    |
| `annotate`           | ✅   | one declared element target; a motivation is required; ids and order are positional                                      |

Explicitly rejected projections:

- `description` changes (the DSL has no description syntax);
- group traits, group properties, and type changes to or from `graph:group`;
- the reserved top-level property `id`, invalid property keys, and non-finite numbers;
- relationship end roles or orders that the built-in operators cannot express;
- custom relationship types;
- updating an implicit element (an element with no declaration);
- adding a group with an explicit id that its alias path cannot reproduce;
- moving a group, an implicit element, or an element that still has children;
- moving an element into a group that the same batch adds;
- annotating a relationship, an implicit element, or more than one target;
- annotating without a motivation that is a plain identifier;
- removing or rewriting an existing annotation.

## 6. Identity and normalization

The projection normalizes the operation result so that text can reproduce it exactly:

- **Names.** A new element without a name takes its generated alias as its name, because a declaration always produces a name.
- **Types and traits.** Both are canonicalized (`service` → `graph:service`) and rendered back with source syntax (`graph:service` → `service`, `cloud:aws.lambda` → `cloud.aws.lambda`).
- **Explicit ids.** An id is written when the object id differs from its scope-qualified alias. An existing explicit `id:` is preserved when its statement is rewritten.
- **New relationships.** Always anonymous with an explicit `id`; adding a named relationship would introduce a new symbol that could shadow an existing reference.
- **Empty annotations.** An empty annotation list is omitted, matching the compiler.
- **Group ids.** A group has no property block, so a new group can only persist an id equal to its scope-qualified alias.
- **Moved elements.** A move writes an explicit `id:` even when the alias stays the same, because the natural id at the new scope differs. The alias is reused when the target scope is free, otherwise a fresh one is planned; every reference to the element is rewritten to its new path.
- **Annotations.** An annotation id is never written: it is `~ann:<targetId>#<index>`, where the index is the clause's position in the target's metadata list, and the annotation array follows declaration order. A supplied id is therefore not persisted, and an annotation without a body becomes an empty text body. Verification aligns the expected annotations with the recompiled order before comparing revisions.

Alias planning for new elements:

1. a valid, free explicit id;
2. a slug of the name;
3. `element`.

The alias skips existing symbols in the target scope, reserved words, and every single-name endpoint that resolves to another object. The last rule prevents a new alias from changing how an existing unqualified reference resolves; a moved element may keep an alias that only its own references use.

## 7. Semantic normalizations

### 7.1 Implicit element garbage collection

Text cannot declare an implicit element that no statement mentions. If an operation removes the last relationship that referenced an implicit element, the operation result may still contain it. Projection drops implicit elements that are no longer referenced by a relationship, a parent, or an annotation, so the target document matches what text can express.

### 7.2 Anonymous relationship id stability

Anonymous relationship ids are positional: `~e:a->b`, then `~e:a->b#1`. Removing or rewriting a counting relationship would renumber later siblings. Projection therefore:

1. records every removed or rewritten anonymous relationship's `(base, index)`;
2. for each base, takes the smallest affected index;
3. materializes an explicit `id:` on surviving anonymous relationships with a larger index, so their original ids survive.

Updating an anonymous edge always writes its explicit id. A chain link cannot carry one, so stabilizing it splits its statement and the id lands on a standalone edge.

### 7.3 Moves rewrite references

A moved declaration keeps its identity through the explicit `id:`, but the path that reaches it changes. Projection therefore:

1. deletes the old statement, leading comments included, and appends the re-rendered statement to the target block;
2. rewrites every endpoint in `references` whose target moved, using the new scope-qualified path;
3. skips references inside statements that are rewritten or deleted, because those statements render the new path themselves.

The path is written in full (`backend.api`), which resolves from the root and therefore from every scope.

A forced container removal promotes its children, and the projection treats each promoted declaration as a move.

### 7.4 Chain-link rewriting

A chain statement cannot express a per-link alias, label, trait or property, so touching one link rewrites the whole statement:

1. removed links disappear;
2. untouched runs between them stay chain expressions, keeping the operator and endpoint order they were written with, because an anonymous id's base follows that order;
3. an updated link, or one whose positional id would shift, becomes a standalone edge with an explicit `id:`.

Links keep their original order, so untouched runs keep their anonymous counts. A chain whose every link is removed is a deletion, not a split.

## 8. Failure model

| Status        | Cause                                                                           | Text           |
| ------------- | ------------------------------------------------------------------------------- | -------------- |
| `applied`     | every edit was built and the recompiled revision matches                        | projected text |
| `conflict`    | `baseRevision` does not match the current document                              | original       |
| `invalid`     | source is not valid, operations are invalid, or projected text does not compile | original       |
| `unsupported` | legal operations whose result has no text representation                        | original       |
| `unverified`  | edits overlap, or the recompiled revision differs from the target               | original       |

Stable diagnostic codes:

- `E_PATCH_UNSUPPORTED`
- `E_PATCH_UNVERIFIED`

`E_REVISION_CONFLICT`, `E_INVALID_OPERATION` and the compile diagnostics are reused unchanged.

## 9. API and CLI

```ts
const result = applyOperationsToText(source, operations, {
  baseRevision,
  strict: true,
});

if (result.status === "applied") {
  writeFileSync(path, result.text);
}
```

`applyOperationsToText` accepts a `SourceFile` or a string and returns `{ status, text, edits, document, revision, diagnostics }`.

```bash
drawdown apply <file> --ops <file|inline-json> \
  [--base-revision <hash>] [--write] [--json] [--strict]
```

- `--ops` accepts an array or `{ operations, baseRevision }`.
- Without `--write`, the projected text is printed to stdout.
- `--json` prints `{ status, revision, text, edits, diagnostics }`.
- Exit code is `0` for `applied`, `1` for any other projection status, and `2` for usage errors.

A workflow can omit `baseRevision` on the first call and pass the returned `revision` into the next one.

## 10. Verification and tests

The implementation is covered by:

- source-map tests for elements, implicit nodes, named/anonymous edges and chain links;
- one success test per supported operation and per cascading removal;
- move, annotate and chain-link success cases, reference rewriting in named edges and chains, annotation order after a move, and one atomic failure test per rejection;
- property tests that reconstruct the text from `edits`, prove untouched bytes are unchanged, and compare the recompiled revision with the normalized operation result;
- atomicity tests for every unsupported category;
- CRLF, comment, semicolon, one-line graph and deterministic-output tests;
- CLI tests for printing, `--write`, `--json`, inline operations, malformed input and conflicts.

## 11. Limits and next steps

- Comments inside a replaced statement are not preserved; comments before it are.
- A replaced statement is re-rendered in the canonical formatter style, so bare-word property values become quoted even when only the name changed.
- Inserted statements use canonical two-space indentation even when the source uses another style.
- A moved statement is appended to the end of its target block; the order of statements inside a block is not preserved.
- A group cannot move: its declaration has no property block, so it cannot carry an explicit `id:`.
- Annotations on relationships are the next projection step.
- A touched chain is rewritten in canonical form: untouched runs keep their chain shape, and the touched link always becomes a standalone edge.
- Text projection still recompiles the whole document for verification. It does not use the incremental `CompilerSession`; see the [incremental specification](incremental.md).
