# Vocabulary property schema · V1.1 specification

- Version: 0.1
- Status: Accepted (implemented in `packages/schema` and `packages/compiler`)
- Corresponding RFC: [0002 core semantic model](../rfc/0002-core-model.md), [0004 compiler](../rfc/0004-compiler.md)
- Related: [V1 IR](ir.md), [V1 grammar](grammar.md)

## 1. Purpose

A property is typed data, not an arbitrary JSON dumping ground. This
specification defines how a vocabulary declares the shape of an object's
property record, how schemas from a Type hierarchy and its Traits compose, and
how the compiler reports violations without sacrificing Draft-mode editing.

The design keeps three boundaries:

- the schema lives in the **Capability Registry**, not in the `.draw` text;
- the schema validates the **property record**, and never rewrites it;
- the Typed IR still stores raw JSON-like `Value`s, so layout, themes and
  renderers do not learn about validation.

## 2. Where a schema lives

`TypeDefinition` and `TraitDefinition` each accept an optional `schema`. The
schema describes the whole property record, therefore its root is an object
schema.

```ts
import {
  builtinVocabularies,
  createRegistry,
  type Vocabulary,
} from "@drawdown/schema";

const demo: Vocabulary = {
  prefix: "demo",
  types: [
    {
      id: "demo:task",
      vocabulary: "demo",
      capabilities: ["connectable", "labelable", "annotation-target"],
      schema: {
        required: ["owner"],
        additionalProperties: false,
        properties: {
          owner: { type: "string", minLength: 1 },
          priority: { type: "integer", minimum: 1, maximum: 5 },
          tags: {
            type: "array",
            items: { type: "string" },
            uniqueItems: true,
          },
        },
      },
    },
  ],
  traits: [
    {
      id: "demo:audited",
      vocabulary: "demo",
      schema: {
        required: ["reviewer"],
        properties: { reviewer: { type: "string" } },
      },
    },
  ],
};

const registry = createRegistry([...builtinVocabularies(), demo]);
```

The text only writes values:

```draw
graph "Plan" {
  ship: demo.task "Ship" with demo.audited {
    owner: "platform"
    priority: 3
    reviewer: "ops"
  }
}
```

Traits accept the same dotted namespace form as types: `with demo.audited`
canonicalizes to `demo:audited`.

The registry is injected by the host. V1.1 has no way to declare a schema in a
document; extension manifest loading landed in V1.8 (`@drawdown/extensions`).

## 3. Schema language

V1.1 accepts a JSON Schema 2020-12 subset. The subset is intentionally small:
it covers typed data and composition, not the whole specification.

### 3.1 Supported keywords

| Keyword                                 | Value                             | Meaning                                                             |
| --------------------------------------- | --------------------------------- | ------------------------------------------------------------------- |
| `type`                                  | one type or an array of types     | `string`, `number`, `integer`, `boolean`, `object`, `array`, `null` |
| `enum`                                  | non-empty array of values         | deep equality against one member                                    |
| `const`                                 | one value                         | deep equality against the value                                     |
| `properties`                            | object of schemas                 | schema per named property                                           |
| `required`                              | array of property names           | every name must be present                                          |
| `additionalProperties`                  | boolean                           | `false` closes the object to unknown keys                           |
| `items`                                 | schema                            | schema applied to every array item                                  |
| `minItems` / `maxItems`                 | non-negative integer              | array length bounds                                                 |
| `uniqueItems`                           | boolean                           | no two items may be deeply equal                                    |
| `minLength` / `maxLength`               | non-negative integer              | string length in Unicode code points                                |
| `pattern`                               | regular expression string         | ECMA-262 search, not implicitly anchored                            |
| `minimum` / `maximum`                   | finite number                     | inclusive numeric bounds                                            |
| `exclusiveMinimum` / `exclusiveMaximum` | finite number                     | exclusive numeric bounds                                            |
| `multipleOf`                            | finite number greater than zero   | numeric divisibility, with a small floating-point tolerance         |
| `title` / `description`                 | string                            | annotation shown in the manifest                                    |
| `default` / `examples`                  | JSON-like value / array of values | annotation only; never injected                                     |

### 3.2 Unsupported keywords

The following are rejected when the vocabulary is registered, instead of being
silently ignored:

`$ref`, `$defs`, `oneOf`, `anyOf`, `allOf`, `not`, `if`, `then`, `else`,
`patternProperties`, `propertyNames`, `dependentRequired`, `dependentSchemas`,
`format`, `contains`, `prefixItems`, and any other keyword outside 3.1.
`additionalProperties` with a schema object is also rejected; only the boolean
form is supported.

Registration establishes that a schema is trustworthy. If a host bypasses
registration, validation only promises deterministic behavior for the subset.

### 3.3 Registration rules

`createRegistry` and `registerVocabulary` throw an `Error` when a schema:

- is not an object, or nests deeper than 32 levels;
- uses a keyword outside 3.1, or a keyword value of the wrong type;
- has an empty `enum`, duplicate `type` entries, duplicate `required` names,
  or an invalid `pattern`;
- has a negative count, a non-integer count, or `minLength > maxLength`,
  `minItems > maxItems`, `minimum > maximum` or `exclusiveMinimum >
  exclusiveMaximum`;
- declares `id` in root `properties` or root `required`;
- is attached to something other than a Type or Trait.

A failed registration is atomic: the vocabulary is not added, its types and
traits are not indexed, and earlier registrations are unchanged.

### 3.4 Root rules and the reserved `id`

A Type/Trait schema describes the property record, so:

- the root `type`, when present, must be exactly `"object"`;
- item, string and number keywords are not allowed at the root;
- `id` is reserved by the IR. It is extracted before validation, so a schema
  may not declare or require it. A nested object property named `id` is
  ordinary data and is allowed.

## 4. Composition

An object is checked against an ordered list of schema sources:

1. its Type;
2. the Type's parent types, nearest first;
3. its Traits, in written order.

For an object of type `graph:service` with `graph:critical`:

| Order | Source                 |
| ----- | ---------------------- |
| 1     | `graph:service`        |
| 2     | `graph:node`           |
| 3     | trait `graph:critical` |

Composition rules:

- **Constraints are conjunctive.** Every source validates the same record;
  every failure is reported.
- **Allowed root keys are the union.** The allowed set is the union of the
  root `properties` of every source. When a source sets
  `additionalProperties: false`, a key is unknown only when it is outside that
  union. This deliberate deviation from strict `allOf` semantics keeps parent
  and Trait properties legal.
- **Required properties are the union.** A property required by any source
  must be present.
- **Nested objects stay local.** Inside a property value, `properties`,
  `required` and `additionalProperties` apply to that object's own schema.
- **Identical issues are reported once.** Duplicates are matched by
  `kind + path + message`; the first declaring source is kept.

For example, `demo:task` closes its root, and `demo:audited` adds `reviewer`.
The composition allows `owner`, `priority`, `tags` and `reviewer`, while
`extra` remains unknown.

## 5. Validation semantics

Values are JSON-like: strings, finite numbers, booleans, `null`, arrays and
objects. The checker follows these rules:

- A type mismatch reports one issue and stops descending into that value.
- `enum` and `const` compare structurally: object key order does not matter,
  and `"1"` is different from `1`.
- String length counts Unicode code points; `pattern` is an unanchored
  ECMA-262 search.
- Number bounds are inclusive unless they are `exclusive*`; `multipleOf`
  allows a `1e-9` relative tolerance.
- Array item schemas run after the length and uniqueness checks.
- Unknown-key checks run only for objects whose schema set
  `additionalProperties: false`; the root record uses the union described in
  section 4.
- `default` is never applied, and values are never coerced. The IR keeps
  exactly what the text wrote.
- Keywords that do not match the value's runtime type (for example `minLength`
  on a number) are ignored, as in JSON Schema.

Missing properties are `required` issues, not `invalid` issues.

## 6. Diagnostics

Three stable codes are added:

| Code                  | Meaning                                                                      | Draft   | Strict |
| --------------------- | ---------------------------------------------------------------------------- | ------- | ------ |
| `W_PROPERTY_INVALID`  | a value violates a type, enum, const, length, pattern, numeric or array rule | warning | error  |
| `W_PROPERTY_REQUIRED` | a required property is absent                                                | warning | error  |
| `W_PROPERTY_UNKNOWN`  | a closed schema does not allow the property                                  | warning | error  |

The code does not change with severity; Strict raises the severity of the same
code, matching `W_UNKNOWN_TYPE`. A Draft document with violations stays
`valid` and remains renderable, so an editor never loses the diagram while a
value is being typed.

The diagnostic points at the statement that declares the object. Property-level
spans are Deferred. `related` names the schema that declared the failing
constraint:

```
declared by type `graph:service`
declared by trait `demo:audited`
```

Messages are deterministic and never end with a period:

```txt
property `memory` must be of type integer
property `note` must be of type string or null
property `runtime` must be one of: "nodejs", "deno"
property `mode` must be "strict"
missing required property `owner`
property `runtme` is not allowed; allowed properties: `runtime`
property `extra` is not allowed; the schema allows no properties
property `owner` must have at least 2 characters
property `owner` must have at most 32 characters
property `slug` must match /^[a-z-]+$/
property `memory` must be at least 0
property `replicas` must be greater than 0
property `cpu` must be at most 64
property `cpu` must be less than 64
property `ratio` must be a multiple of 0.5
property `tags` must have at least 1 item
property `tags` must have at most 3 items
property `tags` must not contain duplicate items
property `limits.cpu` must be at least 1
property `tags[1]` must be of type string
```

Values in messages use JSON quoting for strings and canonical JSON for arrays
and objects. Diagnostic order follows the source order, then the property
writing order, then the `required` order.

## 7. Built-in schemas

The built-in graph vocabulary declares two open schemas. "Open" means
`additionalProperties` is not closed; documents may keep using custom
properties such as `provider`, `timeout` or `limits`.

`graph:node` (inherited by `person`, `application`, `service`, `database`,
`queue` and `external`):

```json
{
  "properties": {
    "tags": {
      "type": "array",
      "items": { "type": "string" },
      "uniqueItems": true,
      "description": "Free-form labels attached to the element."
    }
  }
}
```

`graph:service` (also inherits `graph:node`):

```json
{
  "properties": {
    "runtime": { "type": "string" },
    "memory": { "type": "integer", "minimum": 0 },
    "replicas": { "type": "integer", "minimum": 1 }
  }
}
```

No built-in property is required. A minimal `service "API"` stays valid.

## 8. Manifest

`drawdown schema` includes the **declared** schema for every Type and Trait
that has one. Inheritance is not flattened, so an agent can walk `extends` and
compose the same way the compiler does.

```json
{
  "id": "graph:service",
  "extends": "graph:node",
  "capabilities": ["connectable", "labelable", "annotation-target"],
  "shape": "rounded-rect",
  "schema": {
    "properties": {
      "runtime": { "type": "string" },
      "memory": { "type": "integer", "minimum": 0 },
      "replicas": { "type": "integer", "minimum": 1 }
    }
  }
}
```

## 9. Interaction with other features

- **Operations** may write any `Value`. Validation happens on the next
  compile; in Draft the operation still projects, in Strict the invalid
  document fails the projection check.
- **Incremental sessions** validate every assembled draft. The `cached` path
  remaps validated diagnostics; the `patched` path validates the patched
  draft again; both equal a full compile, including diagnostic spans.
- **Text projection** is unaffected: schemas never add, remove or rewrite
  syntax.
- **View, Layout, Theme and Renderer** never read schemas.
- **Annotations** (`@owner(...)`) and reserved fields such as `name` are not
  properties and are not validated by this feature.

## 10. Limits and next steps

Deferred:

- `$ref`, `$defs` and the composition keywords;
- property-level source spans;
- applying `default`, coercion and `format`;
- cross-field constraints (`if` / `then`, dependencies);
- schemas declared in a document (extension manifest schemas load through V1.8);
- parameterized Traits.

## 11. Acceptance invariants

| Invariant          | Target                                                            |
| ------------------ | ----------------------------------------------------------------- |
| No schema          | Zero property diagnostics; behavior unchanged                     |
| Built-in schemas   | Reference documents remain valid and byte-identical when rendered |
| Draft violation    | `valid` document, warning, diagram still renders                  |
| Strict violation   | `invalid` document, same code, error severity                     |
| Composition        | Conjunctive constraints; union of allowed keys and required names |
| Registration       | Unsupported or unsafe schema throws and registers nothing         |
| Manifest           | Declared schemas are present; inheritance stays explicit          |
| Incremental ≡ full | Diagnostics and spans match on every session path                 |
| Determinism        | Issue order and message text are stable for the same input        |
