import test from "node:test";
import assert from "node:assert/strict";
import { type Value } from "@drawdown/core";
import {
  assertPropertySchema,
  builtinVocabularies,
  createRegistry,
  propertyIssues,
  type PropertySchema,
  type PropertySchemaSource,
  type Vocabulary,
} from "@drawdown/schema";

const OWNER = { kind: "type", id: "test:thing" } as const;

function source(
  schema: PropertySchema,
  id = "test:thing",
  kind: "type" | "trait" = "type",
) {
  return { kind, id, schema };
}

function messages(
  properties: Readonly<Record<string, unknown>>,
  sources: readonly PropertySchemaSource[],
) {
  return propertyIssues(
    properties as Readonly<Record<string, Value>>,
    sources,
  ).map((issue) => issue.message);
}

void test("property types are checked per JSON Schema semantics", () => {
  const sources = [
    source({
      properties: {
        name: { type: "string" },
        count: { type: "integer" },
        ratio: { type: "number" },
        enabled: { type: "boolean" },
        note: { type: ["string", "null"] },
        list: { type: "array", items: { type: "string" } },
        extra: { type: "object" },
      },
    }),
  ];

  assert.deepEqual(
    messages(
      {
        name: 1,
        count: 1.5,
        ratio: "x",
        enabled: "true",
        note: null,
        list: [1],
      },
      sources,
    ),
    [
      "property `name` must be of type string",
      "property `count` must be of type integer",
      "property `ratio` must be of type number",
      "property `enabled` must be of type boolean",
      "property `list[0]` must be of type string",
    ],
  );
});

void test("enum, const and string constraints", () => {
  const sources = [
    source({
      properties: {
        mode: { const: "strict" },
        runtime: { enum: ["nodejs", "deno"] },
        size: { type: "string", minLength: 2, maxLength: 4 },
        slug: { type: "string", pattern: "^[a-z-]+$" },
      },
    }),
  ];

  assert.deepEqual(
    messages(
      { mode: "draft", runtime: "bun", size: "x", slug: "API" },
      sources,
    ),
    [
      'property `mode` must be "strict"',
      'property `runtime` must be one of: "nodejs", "deno"',
      "property `size` must have at least 2 characters",
      "property `slug` must match /^[a-z-]+$/",
    ],
  );
});

void test("enum, const and uniqueItems compare structurally", () => {
  const sources = [
    source({
      properties: {
        mode: { const: { a: 1, b: [true, null] } },
        kind: { enum: [{ id: 1 }, { id: 2 }] },
        items: { type: "array", uniqueItems: true },
      },
    }),
  ];

  assert.deepEqual(
    messages(
      {
        mode: { b: [true, null], a: 1 },
        kind: { id: 2 },
        items: [
          { a: 1, b: 2 },
          { b: 2, a: 1 },
        ],
      },
      sources,
    ),
    ["property `items` must not contain duplicate items"],
  );
});

void test("number and array constraints", () => {
  const sources = [
    source({
      properties: {
        resources: {
          type: "object",
          properties: { memory: { type: "integer", minimum: 1 } },
        },
        replicas: { type: "integer", minimum: 1, maximum: 4 },
        ratio: { type: "number", multipleOf: 0.5 },
        tags: {
          type: "array",
          minItems: 1,
          maxItems: 2,
          uniqueItems: true,
          items: { type: "string" },
        },
      },
    }),
  ];

  assert.deepEqual(
    messages(
      {
        resources: { memory: 0 },
        replicas: 9,
        ratio: 0.3,
        tags: ["api", "api", "db"],
      },
      sources,
    ),
    [
      "property `resources.memory` must be at least 1",
      "property `replicas` must be at most 4",
      "property `ratio` must be a multiple of 0.5",
      "property `tags` must have at most 2 items",
      "property `tags` must not contain duplicate items",
    ],
  );

  assert.deepEqual(messages({ tags: [] }, sources), [
    "property `tags` must have at least 1 item",
  ]);
});

void test("required and additionalProperties cover rest and nested paths", () => {
  const sources = [
    source({
      required: ["owner"],
      additionalProperties: false,
      properties: {
        owner: { type: "string" },
        limits: {
          type: "object",
          required: ["cpu"],
          additionalProperties: false,
          properties: { cpu: { type: "integer" } },
        },
      },
    }),
  ];

  assert.deepEqual(messages({ limits: { gpu: 1 } }, sources), [
    "property `limits.gpu` is not allowed; allowed properties: `cpu`",
    "missing required property `limits.cpu`",
    "missing required property `owner`",
  ]);
});

void test("composition keeps constraints conjunctive and allowed keys unioned", () => {
  const typeSource = source(
    {
      required: ["a"],
      additionalProperties: false,
      properties: { a: { type: "string" }, n: { type: "integer" } },
    },
    "test:type",
  );

  const traitSource = source(
    { properties: { b: { type: "integer" }, n: { minimum: 1 } } },
    "test:trait",
    "trait",
  );

  assert.deepEqual(messages({ a: "x", b: 1, c: true }, [typeSource]), [
    "property `b` is not allowed; allowed properties: `a`, `n`",
    "property `c` is not allowed; allowed properties: `a`, `n`",
  ]);

  assert.deepEqual(
    messages({ a: "x", b: 1, c: true }, [typeSource, traitSource]),
    ["property `c` is not allowed; allowed properties: `a`, `n`, `b`"],
  );

  assert.deepEqual(
    messages({ a: "x", b: 1, n: 0 }, [typeSource, traitSource]),
    ["property `n` must be at least 1"],
  );
});

void test("identical issues from two sources are reported once", () => {
  const first = source({ properties: { n: { type: "integer" } } }, "test:one");

  const second = source(
    { properties: { n: { type: "integer" } } },
    "test:two",
    "trait",
  );

  const issues = propertyIssues({ n: "x" }, [first, second]);

  assert.equal(issues.length, 1);

  assert.equal(issues[0]?.source.id, "test:one");

  assert.equal(issues[0]?.kind, "invalid");
});

void test("registration rejects unsupported keywords and unsafe schemas", () => {
  assert.throws(
    () =>
      assertPropertySchema({ oneOf: [] } as unknown as PropertySchema, OWNER, {
        root: true,
      }),
    /unsupported keyword `oneOf`/,
  );

  assert.throws(
    () =>
      assertPropertySchema({ properties: { id: { type: "string" } } }, OWNER, {
        root: true,
      }),
    /reserved property `id` cannot be declared/,
  );

  assert.throws(
    () => assertPropertySchema({ required: ["id"] }, OWNER, { root: true }),
    /reserved property `id` cannot be required/,
  );

  assert.throws(
    () => assertPropertySchema({ type: "string" }, OWNER, { root: true }),
    /root property schema must be an object schema/,
  );

  assert.throws(
    () =>
      assertPropertySchema(
        { properties: { slug: { type: "string", pattern: "[" } } },
        OWNER,
        { root: true },
      ),
    /valid regular expression/,
  );

  assert.throws(
    () =>
      assertPropertySchema(
        {
          type: "object",
          properties: {
            size: {
              type: "string",
              minLength: 4,
              maxLength: 2,
            },
          },
        },
        OWNER,
      ),
    /minLength.*must not exceed.*maxLength/,
  );

  assert.throws(
    () =>
      assertPropertySchema(
        { additionalProperties: {} } as unknown as PropertySchema,
        OWNER,
      ),
    /additionalProperties.*must be a boolean/,
  );

  assert.doesNotThrow(() =>
    assertPropertySchema(
      {
        type: "object",
        required: ["owner"],
        properties: {
          owner: { type: "string" },
          nested: { type: ["object", "null"] },
        },
      },
      OWNER,
      { root: true },
    ),
  );
});

void test("registration limits schema nesting", () => {
  let schema: PropertySchema = { type: "string" };

  for (let index = 0; index < 40; index += 1) {
    schema = { type: "object", properties: { child: schema } };
  }

  assert.throws(
    () => assertPropertySchema(schema, OWNER, { root: true }),
    /nesting exceeds 32 levels/,
  );
});

const CUSTOM: Vocabulary = {
  prefix: "test",
  types: [
    {
      id: "test:base",
      vocabulary: "test",
      capabilities: [],
      schema: { properties: { base: { type: "boolean" } } },
    },
    {
      id: "test:item",
      vocabulary: "test",
      extends: "test:base",
      capabilities: ["connectable", "labelable", "annotation-target"],
      schema: { properties: { name: { type: "string" } } },
    },
  ],
  traits: [
    {
      id: "test:audited",
      vocabulary: "test",
      schema: { required: ["reviewer"] },
    },
  ],
};

void test("registry composes the type chain and traits in order", () => {
  const registry = createRegistry([...builtinVocabularies(), CUSTOM]);
  const sources = registry.propertySchemasFor("test:item", ["test:audited"]);

  assert.deepEqual(
    sources.map((entry) => `${entry.kind}:${entry.id}`),
    ["type:test:item", "type:test:base", "trait:test:audited"],
  );

  assert.deepEqual(
    registry
      .propertySchemasFor("missing", ["test:audited"])
      .map((entry) => entry.id),
    ["test:audited"],
  );
});

void test("registry rejects an invalid vocabulary atomically", () => {
  const registry = createRegistry(builtinVocabularies());

  const invalid = {
    prefix: "bad",
    types: [
      {
        id: "bad:thing",
        vocabulary: "bad",
        capabilities: [],
        schema: { oneOf: [] },
      },
    ],
    traits: [],
  } as unknown as Vocabulary;

  assert.throws(
    () => registry.registerVocabulary(invalid),
    /unsupported keyword `oneOf`/,
  );

  assert.equal(registry.hasVocabulary("bad"), false);

  assert.equal(registry.resolveType("bad:thing"), undefined);
});

void test("the manifest exposes type and trait schemas", () => {
  const registry = createRegistry([...builtinVocabularies(), CUSTOM]);
  const manifest = registry.manifest();

  const graph = manifest.vocabularies.find(
    (vocabulary) => vocabulary.prefix === "graph",
  );

  const service = graph?.types.find((type) => type.id === "graph:service");

  const custom = manifest.vocabularies.find(
    (vocabulary) => vocabulary.prefix === "test",
  );

  assert.equal(service?.schema?.properties?.memory?.type, "integer");

  assert.deepEqual(service?.schema?.properties?.replicas?.minimum, 1);

  assert.equal(
    custom?.types.find((type) => type.id === "test:item")?.schema?.properties
      ?.name?.type,
    "string",
  );

  assert.deepEqual(custom?.traits[0]?.schema?.required, ["reviewer"]);
});
