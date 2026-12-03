# RFC 0002 · Core semantic model

- Status: Accepted (V1 implemented)
- Stage: second stage of the design conversation
- Corresponding decisions: D-004, D-005, S-002, S-009, S-010
- Implementation: `packages/core/src/ir.ts`, `packages/compiler/src/*`

## 1. Boundaries of Core

Core does not define “what shape every diagram has”; it defines **the identity, structure, relationship, and reference capabilities that all models can share**.

It is closer to a lightweight meta-model than to a general-purpose Graph Schema:

- No `x` / `y` / `width` / `height`
- No SVG Shape / Fill / Stroke / Font
- No layout direction, spacing, or algorithm parameters
- No concrete domain diagram types

## 2. Trade-offs among existing models

| Design                     | Adopted | Purpose                                                      |
| -------------------------- | ------- | ------------------------------------------------------------ |
| Property Graph (TinkerPop) | High    | Graph domain: directed, binary, with properties              |
| RDF                        | Medium  | Typed relationships, the idea of resource references         |
| UML meta-model             | High    | Relationships as first-class objects, ownership, annotations |
| ELK                        | High    | Layout adapter layer, does not enter Core                    |

Key lesson: UML treats a Relationship itself as an Element. A relationship can have identity, type, properties, multiple participants, annotations, and a lifecycle.

## 3. Six core concepts

### Element

An identifiable model element. We use `Element` rather than `Entity` because it must also represent services, states, participants, annotations, relationships, and logical containers.

| Field         | Type                    | Purpose                          |
| ------------- | ----------------------- | -------------------------------- |
| `id`          | `Id`                    | Stable identity (opaque string)  |
| `type`        | `TypeRef`               | Semantic type (`prefix:name`)    |
| `name`        | `string?`               | Readable label                   |
| `description` | `string?`               | Detailed description             |
| `traits`      | `TypeRef[]`             | Additional semantic capabilities |
| `properties`  | `Record<string, Value>` | Typed data                       |

Deliberately no coordinates, size, color, or shape — they are not part of an Element's semantics.

### Relationship

A relationship is a first-class object with an independent ID, just like an Element:

```ts
interface Relationship {
  id: Id;
  type: TypeRef;
  name?: string;
  traitRefs: TypeRef[];
  properties: Record<string, Value>;
  ends: RelationshipEnd[]; // { role, ref }
}
```

Drawdown adopts the **Relationship Ends** model rather than hard-coding `source` / `target`:

- `source` / `target` are only the Graph domain's interpretation of the two ends;
- other domains may have n-ary relationships (project membership, collaboration);
- directionality is expressed by the relationship type: `graph:directed-edge` / `graph:undirected-edge` / `graph:bidirectional-edge`, not hidden in an arrow symbol.

### Reference

A reference points at an existing element instead of copying content:

```ts
interface ElementRef {
  modelId: Id;
  elementId: Id;
}
```

V1 implements only in-document references; cross-document references keep the structure (`document?`) and are Deferred.

### Property

A property is typed data, not an arbitrary JSON dumping ground:

- validity is decided by the Schema of the Element Type / Trait;
- JSON Schema is reused for structural validation; cross-element references and end constraints are the Semantic Validator's job;
- properties must not be confused with layout or theme properties.

V1.1 wires up a JSON Schema 2020-12 subset. A Type or Trait declares a
property schema in the registry; violations are Draft warnings and Strict
errors, and the raw value still enters the IR. The supported subset and the
composition rules are specified in the
[property schema specification](../spec/property-schema.md).

### Annotation

An annotation can be linked to one or more elements:

```ts
interface Annotation {
  id: Id;
  type: TypeRef;
  targets: ElementRef[];
  body?: { type: "text" | "markdown"; value: string };
  motivation?: string;
}
```

A Note that must be drawn is an ordinary node in the Graph Model, not an Annotation. The two must not contaminate each other.

### Containment

Containment is a structural relationship, not an ordinary Relationship:

- a child element has at most one semantic parent;
- containment cycles are not allowed;
- containment is not the same as Visual Grouping.

V1 stores it as `Element.parent?: ElementRef`; child indexes are generated on demand by the compiler/projection, avoiding two copies of parent-child data that could disagree.

## 4. Three-part identity

| Concept | Example                   | Stability                 | Purpose        |
| ------- | ------------------------- | ------------------------- | -------------- |
| ID      | `backend.api` / `01JABC…` | Stable                    | IR identity    |
| Alias   | `api`                     | Source symbol, renameable | Text reference |
| Label   | `Order API`               | Freely editable           | Display        |

Rules:

1. An explicit ID always wins (the `id: "…"` property).
2. Without an explicit ID, V1 uses the scope-qualified alias as the ID (see `spec/ir.md` ID-001).
3. Renaming the Label does not affect the ID; renaming the Alias changes the ID in V1 and needs an explicit `id:` to persist it.
4. Never use the display label as identity.

The gap between V1's temporary strategy and the target design is recorded in the IR spec.

## 5. Type / Trait / Property

| Concept  | Answers                                  | Syntax example                        |
| -------- | ---------------------------------------- | ------------------------------------- |
| Type     | What the object is                       | `api: service "Order API"`            |
| Trait    | Which extra semantic capabilities it has | `with critical, externally-visible`   |
| Property | Concrete data                            | `{ runtime: "nodejs", memory: 1024 }` |

- A single primary type plus multiple Traits (no multiple inheritance).
- Traits currently take no parameters; parameterized Traits are Deferred, to avoid introducing an expression system too early.
- Types are managed by namespace: `core:`, `graph:`, and third-party `mycompany:`.

## 6. Strict Mode and Draft Mode

Semantic validation is strict, but incomplete states during editing are allowed:

| Mode   | Behavior                                                                             |
| ------ | ------------------------------------------------------------------------------------ |
| Draft  | Keeps placeholders for unresolved references, emits diagnostics, and keeps compiling |
| Strict | Unresolved references, unknown types, and the like are promoted to errors            |

`CompilationState` has three states:

```ts
type CompilationState =
  | { status: "valid"; document: SemanticDocument; diagnostics }
  | { status: "incomplete"; draft: DraftDocument; diagnostics }
  | { status: "invalid"; draft: DraftDocument; diagnostics };
```

## 7. Validation rules

| Rule                                    | Level   |
| --------------------------------------- | ------- |
| ID is unique within the document        | Error   |
| Alias is unique within the same scope   | Error   |
| References resolve (Strict)             | Error   |
| Containment is acyclic                  | Error   |
| A relationship has exactly two ends     | Error   |
| Relationship ends must be Elements      | Error   |
| Parent element must be a container      | Warning |
| Relationship ends should be connectable | Warning |
| Unknown type / Trait (Draft)            | Warning |
| Unknown type / Trait (Strict)           | Error   |

Several disconnected nodes are not an error; connectivity is decided by domain rules.

## 8. Conclusions on three open questions

| Question                                      | Conclusion                                                            |
| --------------------------------------------- | --------------------------------------------------------------------- |
| Should a Relationship have an independent ID? | Yes. AI needs to modify, annotate, and diff it independently          |
| May an Element have multiple Types?           | No. A single primary type + Traits                                    |
| Does Core natively support Port?              | No. Port is an optional Graph domain extension, not implemented in V1 |

## 9. V1 implementation status

| Item                                   | Status                                                             |
| -------------------------------------- | ------------------------------------------------------------------ |
| Element / Relationship / ends / parent | Implemented                                                        |
| ID rules                               | Implemented (V1 simplified strategy)                               |
| Traits / Properties                    | Implemented (property schema subset)                               |
| Annotations                            | Implemented (`@name("…")` metadata → Annotation)                   |
| Draft / Strict                         | Implemented                                                        |
| Validation rules                       | Implemented (ID, alias, references, containment, ends, type/Trait) |
| Port / n-ary relationships             | Deferred                                                           |
