import test from "node:test";
import assert from "node:assert/strict";
import {
  compileText,
  type CompileOptions,
  type CompileResult,
} from "@drawdown/compiler";
import {
  builtinVocabularies,
  createRegistry,
  type Vocabulary,
} from "@drawdown/schema";

function compile(source: string, options: CompileOptions = {}) {
  return compileText(source, { path: "test.draw", ...options });
}

function diagnostic(result: CompileResult, code: string) {
  return result.state.diagnostics.find((entry) => entry.code === code);
}

function messages(result: CompileResult) {
  return result.state.diagnostics.map((entry) => entry.message);
}

const TASK: Vocabulary = {
  prefix: "test",
  types: [
    {
      id: "test:task",
      vocabulary: "test",
      capabilities: ["connectable", "labelable", "annotation-target"],
      schema: {
        required: ["owner"],
        additionalProperties: false,
        properties: {
          owner: { type: "string", minLength: 2 },
          priority: { type: "integer", minimum: 1, maximum: 5 },
        },
      },
    },
  ],
  traits: [
    {
      id: "test:audited",
      vocabulary: "test",
      schema: {
        required: ["reviewer"],
        properties: { reviewer: { type: "string" } },
      },
    },
  ],
};

const RELATIONSHIPS: Vocabulary = {
  prefix: "graph",
  types: [
    {
      id: "graph:node",
      vocabulary: "graph",
      capabilities: ["connectable", "labelable", "annotation-target"],
    },
    {
      id: "graph:directed-edge",
      vocabulary: "graph",
      capabilities: ["annotation-target"],
      schema: {
        properties: { weight: { type: "number", minimum: 0 } },
      },
    },
  ],
  traits: [],
};

void test("the built-in service schema accepts the reference properties", () => {
  const result = compile(
    [
      'graph "G" {',
      '  api: service "API" {',
      '    runtime: "nodejs"',
      "    memory: 1024",
      "    replicas: 3",
      "    tags: [backend, critical]",
      "  }",
      "}",
      "",
    ].join("\n"),
  );

  assert.equal(result.state.status, "valid");

  assert.deepEqual(result.state.diagnostics, []);
});

void test("the built-in schemas stay open for other properties", () => {
  const result = compile(
    [
      'graph "G" {',
      '  api: service "API" {',
      '    provider: "stripe"',
      "    timeout: 30",
      "    limits: { cpu: 2, memory: 4096 }",
      "  }",
      "}",
      "",
    ].join("\n"),
  );

  assert.equal(result.state.status, "valid");

  assert.deepEqual(result.state.diagnostics, []);
});

void test("invalid values warn in Draft and error in Strict", () => {
  const source = [
    'graph "G" {',
    '  api: service "API" {',
    '    memory: "lots"',
    "  }",
    "}",
    "",
  ].join("\n");

  const draft = compile(source);
  const warning = diagnostic(draft, "W_PROPERTY_INVALID");

  assert.equal(draft.state.status, "valid");

  assert.equal(draft.state.diagnostics.length, 1);

  assert.equal(warning?.severity, "warning");

  assert.equal(warning?.message, "property `memory` must be of type integer");

  assert.equal(
    warning?.related?.[0]?.message,
    "declared by type `graph:service`",
  );

  assert.ok(warning?.span);

  assert.ok(
    source.slice(warning.span.start, warning.span.end).includes("api: service"),
  );

  const strict = compile(source, { strict: true });
  const error = diagnostic(strict, "W_PROPERTY_INVALID");

  assert.equal(strict.state.status, "invalid");

  assert.equal(error?.severity, "error");

  assert.equal(error?.code, warning?.code);
});

void test("every violated built-in constraint is reported once", () => {
  const result = compile(
    [
      'graph "G" {',
      '  api: service "API" {',
      '    memory: "lots"',
      "    replicas: 0",
      "    tags: [backend, backend]",
      "  }",
      "}",
      "",
    ].join("\n"),
  );

  assert.equal(result.state.status, "valid");

  assert.deepEqual(messages(result), [
    "property `memory` must be of type integer",
    "property `replicas` must be at least 1",
    "property `tags` must not contain duplicate items",
  ]);
});

void test("a vocabulary can close its schema and require properties", () => {
  const registry = createRegistry([...builtinVocabularies(), TASK]);

  const source = [
    'graph "G" {',
    '  task: test.task "Task" {',
    '    owner: "a"',
    "    priority: 9",
    "    extra: true",
    "  }",
    "}",
    "",
  ].join("\n");

  const draft = compile(source, { registry });

  assert.equal(draft.state.status, "valid");

  assert.deepEqual(messages(draft), [
    "property `owner` must have at least 2 characters",
    "property `priority` must be at most 5",
    "property `extra` is not allowed; allowed properties: `owner`, `priority`",
  ]);

  const strict = compile(source, { registry, strict: true });

  assert.equal(strict.state.status, "invalid");

  assert.equal(
    strict.state.diagnostics.filter((entry) =>
      entry.code.startsWith("W_PROPERTY_"),
    ).length,
    3,
  );
});

void test("required properties are missing rather than invalid", () => {
  const registry = createRegistry([...builtinVocabularies(), TASK]);

  const result = compile(
    [
      'graph "G" {',
      '  task: test.task "Task" {',
      "    priority: 2",
      "  }",
      "}",
      "",
    ].join("\n"),
    { registry },
  );

  assert.deepEqual(messages(result), ["missing required property `owner`"]);

  assert.equal(diagnostic(result, "W_PROPERTY_REQUIRED")?.severity, "warning");
});

void test("trait schemas compose with the type schema", () => {
  const registry = createRegistry([...builtinVocabularies(), TASK]);

  const invalid = compile(
    [
      'graph "G" {',
      '  task: test.task "Task" with test.audited {',
      '    owner: "team"',
      "    reviewer: 3",
      "  }",
      "}",
      "",
    ].join("\n"),
    { registry },
  );

  assert.deepEqual(messages(invalid), [
    "property `reviewer` must be of type string",
  ]);

  const missing = compile(
    [
      'graph "G" {',
      '  task: test.task "Task" with test.audited {',
      '    owner: "team"',
      "  }",
      "}",
      "",
    ].join("\n"),
    { registry },
  );

  assert.deepEqual(messages(missing), ["missing required property `reviewer`"]);
});

void test("relationship schemas cover named and anonymous edges", () => {
  const registry = createRegistry([RELATIONSHIPS]);

  for (const edge of [
    "a -> b { weight: -1 }",
    "read = a -> b { weight: -1 }",
  ]) {
    const source = [
      'graph "G" {',
      '  a: node "A"',
      '  b: node "B"',
      `  ${edge}`,
      "}",
      "",
    ].join("\n");

    const draft = compile(source, { registry });
    const warning = diagnostic(draft, "W_PROPERTY_INVALID");

    assert.equal(draft.state.status, "valid");

    assert.equal(warning?.message, "property `weight` must be at least 0");

    assert.ok(warning?.span);

    assert.ok(
      source.slice(warning.span.start, warning.span.end).includes("weight: -1"),
    );

    const strict = compile(source, { registry, strict: true });

    assert.equal(strict.state.status, "invalid");
  }
});

void test("unknown types skip their schema but trait schemas still apply", () => {
  const registry = createRegistry([...builtinVocabularies(), TASK]);

  const result = compile(
    [
      'graph "G" {',
      '  task: test.missing "Task" with test.audited {',
      "    reviewer: 3",
      "  }",
      "}",
      "",
    ].join("\n"),
    { registry },
  );

  assert.equal(result.state.status, "valid");

  assert.ok(diagnostic(result, "W_UNKNOWN_TYPE"));

  assert.equal(
    diagnostic(result, "W_PROPERTY_INVALID")?.message,
    "property `reviewer` must be of type string",
  );
});

void test("the reserved id property is never schema data", () => {
  const result = compile(
    [
      'graph "G" {',
      '  api: service "API" {',
      '    id: "custom"',
      "  }",
      "}",
      "",
    ].join("\n"),
  );

  assert.equal(result.state.status, "valid");

  assert.deepEqual(result.state.diagnostics, []);

  if (result.state.status !== "valid") throw new Error("unreachable");

  assert.ok(result.state.document.models["main"]?.elements["custom"]);
});

void test("documents without schemas keep zero property diagnostics", () => {
  const result = compile(
    [
      'graph "G" {',
      '  db: database "DB" {',
      "    anything: { nested: [1, true, null] }",
      "  }",
      "}",
      "",
    ].join("\n"),
  );

  assert.equal(result.state.status, "valid");

  assert.deepEqual(result.state.diagnostics, []);
});
