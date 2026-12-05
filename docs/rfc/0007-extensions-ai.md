# RFC 0007 · Extension system, AI-native protocol and interaction runtime

- Status: Proposed (V1.8 implements declarative extension loading for vocabularies and themes; code extensions, MCP and the interaction runtime remain Deferred)
- Stage: seventh stage (not written in the design conversation; filled in during repository initialization)
- Corresponding decisions: E-001 … E-014, E-018
- Implementation: Types, operations and the capability manifest are in the repository; V1.8 adds the declarative manifest loader (`packages/extensions`). Code extensions, MCP and the interaction runtime are Deferred.

## 0. Why this phase

The first six phases covered language, semantics, compilation, layout and visuals. Two things remain that decide whether Drawdown is “a more elegant Mermaid” or “a visual infrastructure”:

1. **How third parties extend it**: types, shapes, themes, renderers, layout engines, import/export.
2. **How AI modifies graphics safely**: not by rewriting the whole text, but by local operations on stable objects.

At the end of Phase 6 the conversation listed both items as “the next phase” without elaborating. This RFC fills in the design and states the V1 boundary.

---

## 1. Extension system

### 1.1 Extension unit

One extension = one npm package + a `drawdown` manifest field in `package.json`. **Extensions do not modify Core syntax.**

```json
{
  "name": "@drawdown/aws",
  "version": "0.2.0",
  "drawdown": {
    "apiVersion": "0.1",
    "id": "drawdown.aws",
    "engines": { "drawdown": ">=0.1.0 <0.2.0" },
    "provides": {
      "vocabularies": ["./vocabularies/aws.json"],
      "shapes": ["./shapes/lambda.json"],
      "components": ["./components/aws-card.json"],
      "themes": ["./themes/aws-light.json"],
      "importers": ["./importers/cloudformation.js"]
    },
    "permissions": ["shape", "theme"]
  }
}
```

### 1.2 Extension kinds

| Kind                | Provides                       | Contains code | V1                                                                     |
| ------------------- | ------------------------------ | ------------- | ---------------------------------------------------------------------- |
| vocabulary          | Types, Traits, Property Schema | No (JSON)     | Built-in core/graph; V1.8 declarative manifests                        |
| theme               | Tokens and semantic mapping    | No            | Built-in + declared paint and geometry (V1.4); extension themes (V1.8) |
| shape               | Geometric primitives           | No            | Built-in; extension shapes deferred                                    |
| iconPack            | Iconify JSON icon data         | No            | Implemented (V1.9, `provides.iconPacks`)                               |
| component           | Visual components + slots      | No            | Deferred                                                               |
| renderer            | Rendering backend              | Yes           | SVG only                                                               |
| layout              | Layout engine                  | Yes           | Built-in layered only                                                  |
| importer / exporter | Format conversion              | Yes           | Deferred                                                               |

### 1.3 Registration, naming and capabilities

- Type references are uniformly `prefix:name`; the built-ins are `core:` and `graph:`.
- Once an extension registers a Vocabulary, its types can be used in text: `api: aws.lambda "Fn"`.
- A duplicate prefix or duplicate type ID is a registration error, not a compile warning.
- A type can declare capabilities: `container`, `connectable`, `labelable`, `annotation-target`, `port`.
- The compiler depends only on the **CapabilityRegistry** interface and never imports extension implementations.

### 1.4 Versioning and compatibility

- An extension declares `apiVersion` (the host interface version) and `engines.drawdown` (the semantic range).
- Incompatible extensions are skipped and produce a `W_EXTENSION_INCOMPATIBLE` diagnostic instead of failing the whole document.
- When an extension is missing, unknown types degrade per the Draft/Strict rules: Draft warns and keeps the type string, Strict errors.
- The extension API itself follows semver; before 1.0, Core may make breaking changes but must provide migration notes.

### 1.5 Failure isolation

- A parse failure in a declarative extension (JSON) affects only that extension.
- Code extensions (renderer / layout / importer) run in the host process; exceptions must be caught and degrade to the built-in implementation.
- The compiler core stays a pure function: same source + same registry → same IR.

---

## 2. AI-native protocol

### 2.1 The four principles

1. **AI operates on semantics, not coordinates.**
2. **AI makes local changes rather than rewriting the whole text.**
3. **Every change carries a revision, and conflicts are returned explicitly.**
4. **Capabilities are discoverable: AI does not need the whole language documentation shoved into its context.**

### 2.2 Capability discovery

`drawdown schema --json` emits a machine-readable manifest:

```json
{
  "name": "drawdown",
  "formatVersion": "0.1",
  "grammarVersion": "0.1",
  "vocabularies": [
    {
      "prefix": "graph",
      "types": [
        {
          "id": "graph:service",
          "extends": "graph:node",
          "capabilities": ["connectable", "labelable", "annotation-target"],
          "shape": "rounded-rect"
        }
      ],
      "traits": [{ "id": "graph:critical" }]
    }
  ],
  "limits": { "maxElements": 10000, "maxRelationships": 20000 }
}
```

A typical Agent context needs only: the manifest + the current document IR + diagnostics, not a full Mermaid-style syntax manual.

### 2.3 Semantic operation protocol

The only entry point for changes (the in-memory version is Implemented in V1):

```ts
type Operation =
  | { op: "addElement"; element: NewElementInput }
  | { op: "updateElement"; id: string; patch: ElementPatch }
  | { op: "removeElement"; id: string; force?: boolean }
  | { op: "moveElement"; id: string; parentId: string | null }
  | { op: "addRelationship"; relationship: NewRelationshipInput }
  | { op: "updateRelationship"; id: string; patch: RelationshipPatch }
  | { op: "removeRelationship"; id: string }
  | { op: "annotate"; annotation: NewAnnotationInput }
  | { op: "transaction"; operations: Operation[] };

applyOperations(document, operations, { baseRevision })
  → { status: "applied" | "conflict" | "invalid",
      document, revision, diagnostics }
```

Design points:

- Operations modify the IR, not the text.
- `baseRevision` is a hash of the document content; a mismatch returns `conflict` and never half-writes.
- Removing a container is rejected by default unless `force` is given; a forced removal moves its child elements up one level.
- A transaction is a list of operations; on failure it reports through the returned diagnostics and produces no implicit partial commit.
- All operations are serializable, which suits MCP tool calls and HTTP APIs.

### 2.4 Revision and structured diff

- Revision = the SHA-256 of the canonicalized JSON.
- Canonicalization: object keys sorted, arrays keep their order, undefined ignored.
- The semantic diff is authoritative; the text diff is a projection.
- A conflict returns structured information: the expected revision, the current revision and the index of the failing operation.

### 2.5 Text projection (V1.1)

After a semantic operation succeeds, the `.draw` text is updated by a projection layer, not by rewriting the document:

1. `compile()` exposes a source map from every object id to its declaring statement.
2. The projector diffs the operation result against the current document.
3. It replaces only the affected statements, inserts new declarations at the target scope anchor, and removes statements that the operation deleted.
4. Unmodified bytes and leading comments are preserved; an explicit `id:` is persisted whenever identity cannot be derived from the alias.
5. It recompiles the patched text and compares the document revision before returning success.

V1.1 implements this for every operation: the structural operations (`addElement`, `updateElement`, `removeElement`, `addRelationship`, `updateRelationship`, `removeRelationship`, transactions), plus `moveElement` (the declaration moves to the target container with an explicit `id:` and every endpoint that pointed at it is rewritten), `annotate` (written as a `@name(value)` clause on the target statement) and chain-link rewriting (a touched chain keeps its untouched runs as chains and turns the touched link into a standalone edge). The CLI `drawdown apply` exposes the layer. The full contract is in the [text projection specification](../spec/text-projection.md).

### 2.6 MCP surface (design)

| Type     | Name                       | Purpose                                            |
| -------- | -------------------------- | -------------------------------------------------- |
| tool     | `drawdown_compile`         | source → state + IR + diagnostics                  |
| tool     | `drawdown_validate`        | validate only, no rendering                        |
| tool     | `drawdown_schema`          | capability manifest                                |
| tool     | `drawdown_query`           | query elements by type/relationship/property       |
| tool     | `drawdown_apply`           | apply semantic operations, return the new revision |
| resource | `drawdown://document/<id>` | current IR                                         |
| resource | `drawdown://schema`        | capability manifest                                |

Principle: tools return structured data, and errors use diagnostic codes rather than being papered over with natural language.

---

## 3. Interaction runtime (Interactive Canvas)

### 3.1 Event → intent → operation

```
pointer drag  →  SetLayoutOverride  →  ViewState (does not change semantics)
node creation →  addElement         →  Semantic Document
edge drawing  →  addRelationship    →  Semantic Document
selection     →  StyleState         →  Scene Overlay
```

Dragging a node produces only a layout override, never an `updateElement`. This is the interaction-layer continuation of “changing the layout does not change semantics”.

### 3.2 ViewState

Layout overrides must be persisted, but **must not enter the DSL or the Semantic IR**:

```ts
interface ViewState {
  viewId: string;
  documentRevision: string;
  overrides: Record<string, { x: number; y: number; pinned: boolean }>;
}
```

- ViewState is stored and versioned separately from the document.
- When the Document Revision changes, stale overrides may be dropped or flagged.
- Static image export excludes ViewState; the interactive editor includes it.

### 3.3 Undo / Redo

- The operation transaction log is the only source of history.
- Text edits and canvas edits enter the same log.
- Undo is inverse operation + revision rollback, not “re-parse the whole text”.

### 3.4 Collaboration (no CRDT in V1)

- Optimistic concurrency control based on revision.
- Conflicts are returned explicitly; the UI or the Agent decides the merge strategy.
- Property-level last-writer-wins is an acceptable V1 strategy; CRDT is left for when real-time multi-user collaboration is needed.
- Multiple Agents modifying different objects in parallel can be handled with baseRevision + retry.

---

## 4. Trust and safety

- Declarative extensions are data: a parse failure does not affect document compilation.
- Code extensions run in the host process or a Worker and must be explicitly allowed.
- SVG output sanitization: by default no `<script>`, `foreignObject`, event handlers or external references are emitted.
- Importers (Mermaid / D2) are code extensions and must be sandboxed or explicitly trusted.
- Agents act only through the semantic operation interface; arbitrary file system or network access is not allowed.

---

## 5. Decision record

| ID    | Decision                                                                                                                            | Status                                                                |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| E-001 | Extension unit = npm package + `drawdown` manifest, without modifying Core syntax                                                   | Accepted (V1.8 loader Implemented)                                    |
| E-002 | Extension kinds: vocabulary / theme / iconPack / shape / component / renderer / layout / importer / exporter                        | Partial (vocabulary/theme/iconPack Implemented; other kinds Deferred) |
| E-003 | Type namespace `prefix:name`, built-in `core` / `graph`, conflicts are registration errors                                          | Accepted (built-in parts Implemented)                                 |
| E-004 | The capability registry is injected by the host; the compiler core stays a pure function and does not dynamically import extensions | Accepted                                                              |
| E-005 | Unknown type / Trait: Draft warns, Strict errors                                                                                    | Accepted (Implemented)                                                |
| E-006 | Manifest version `apiVersion` + `engines`; incompatible extensions are skipped and diagnosed                                        | Accepted (Implemented)                                                |
| E-007 | Semantic operations are the single change entry point for AI / canvas; text is a projection                                         | Accepted (Implemented, including chain rewriting)                     |
| E-008 | Revision content hash + baseRevision; conflicts are returned structurally and never half-written                                    | Accepted (Implemented)                                                |
| E-009 | AI discovery through `drawdown schema --json` and MCP tools                                                                         | Accepted (CLI manifest Implemented)                                   |
| E-010 | Layout overrides belong to ViewState and do not enter the DSL / IR                                                                  | Proposed                                                              |
| E-011 | Interactive editing maps to operations; dragging does not modify semantics                                                          | Proposed                                                              |
| E-012 | Trust boundary: declarative extensions are safe, code extensions are explicitly trusted, SVG output is sanitized                    | Partial (declarative data only; code extensions Deferred)             |
| E-013 | Undo/Redo = the operation transaction log, shared by text and canvas                                                                | Proposed                                                              |
| E-014 | No CRDT in V1; conflicts are exposed as diagnostics                                                                                 | Accepted                                                              |

## 6. Open questions

1. Should extensions be allowed to declare dependencies explicitly in the text (`import "@drawdown/aws"`)? V1 only parses imports; it does not resolve dependencies.
2. Should the capability manifest include “example snippets” to lower the Agent's prompt cost?
3. Should the semantic operation protocol support a batch validation mode (dry-run)?
4. Invalidation strategy for ViewState against the document revision: drop, migrate or flag?
5. Sandbox granularity for code extensions: process, Worker or WASM?
6. With multiple concurrent Agents, does revision retry need server-side coordination?

## 7. Phased rollout

| Phase         | Content                                                                                  |
| ------------- | ---------------------------------------------------------------------------------------- |
| V1 (complete) | Built-in types/capabilities, semantic operations, Revision, `schema --json`, `ir --json` |
| V1.1          | CST text projection (structural operations), operation dry-run                           |
| V1.8          | Declarative extension manifest loading: vocabulary and theme provides                    |
| V2            | Shape/Theme extensions, ELK adapter, MCP server, LSP                                     |
| V3            | Interaction runtime, ViewState, undo/redo, collaboration                                 |

## 8. V1 implementation status

| Item                                       | Status                                                                |
| ------------------------------------------ | --------------------------------------------------------------------- |
| Semantic operations + Revision + conflicts | Implemented (`packages/operations`)                                   |
| Capability manifest                        | Implemented (`drawdown schema --json`)                                |
| Extension manifest and loading             | Implemented for vocabularies and themes (V1.8, `packages/extensions`) |
| Lossless CST                               | Implemented (`packages/language`)                                     |
| Text projection                            | Implemented for every operation (`packages/patch`)                    |
| MCP / LSP                                  | Deferred                                                              |
| ViewState / interaction runtime            | Deferred                                                              |
