import test from "node:test";
import assert from "node:assert/strict";
import { CompilerSession, compileText } from "@drawdown/compiler";

const PATH = "views.draw";

function compile(source: string, strict = false) {
  return compileText(source, { path: PATH, strict });
}

const SELECTED = [
  'graph "Views" {',
  '  view "Services" {',
  "    direction: right",
  "    include: [",
  "      { type: service },",
  "      { trait: critical },",
  '      { id: "backend.api" },',
  "      { group: backend }",
  "    ]",
  "    exclude: [{ type: queue }]",
  "    groups: [",
  '      { name: "Core", members: ["backend.api", "backend.db"] },',
  '      { name: "Edge", members: [backend] }',
  "    ]",
  "  }",
  "",
  '  backend: group "Backend" {',
  '    api: service "API" with critical',
  '    db: database "DB"',
  "  }",
  "",
  '  cache: database "Cache"',
  "}",
  "",
].join("\n");

void test("view selectors are normalized and resolved to ids", () => {
  const result = compile(SELECTED);

  assert.equal(result.state.status, "valid");

  const view = result.views[0];

  assert.ok(view);

  assert.equal(view.name, "Services");

  assert.deepEqual(view.include, [
    { kind: "type", value: "graph:service" },
    { kind: "trait", value: "graph:critical" },
    { kind: "id", value: "backend.api" },
    { kind: "group", value: "backend" },
  ]);

  assert.deepEqual(view.exclude, [{ kind: "type", value: "graph:queue" }]);

  assert.deepEqual(view.groups, [
    { name: "Core", members: ["backend.api", "backend.db"] },
    { name: "Edge", members: ["backend"] },
  ]);

  assert.equal(view.options["direction"], "right");
});

void test("unknown types and traits in selectors follow Draft and Strict", () => {
  const source = [
    'graph "G" {',
    '  view "V" {',
    "    include: [{ type: gadget }]",
    "    exclude: [{ trait: mystery }]",
    "  }",
    "}",
    "",
  ].join("\n");

  const draft = compile(source);

  assert.equal(draft.state.status, "valid");

  assert.deepEqual(
    draft.state.diagnostics.map((diagnostic) => diagnostic.code),
    ["W_UNKNOWN_TYPE", "W_UNKNOWN_TRAIT"],
  );

  assert.deepEqual(draft.views[0]?.include, [
    { kind: "type", value: "graph:gadget" },
  ]);

  assert.equal(compile(source, true).state.status, "invalid");
});

void test("malformed selectors and groups become Draft warnings", () => {
  const source = [
    'graph "G" {',
    '  view "V" {',
    '    include: "service"',
    "    exclude: [{ type: service, trait: critical }]",
    '    groups: { name: "A", members: [a] }',
    "  }",
    '  a: service "A"',
    "}",
    "",
  ].join("\n");

  const draft = compile(source);

  assert.equal(draft.state.status, "valid");

  assert.deepEqual(
    draft.state.diagnostics.map((diagnostic) => diagnostic.code),
    ["W_VIEW_INVALID", "W_VIEW_INVALID", "W_VIEW_INVALID"],
  );

  assert.deepEqual(draft.views[0]?.include, []);

  assert.deepEqual(draft.views[0]?.exclude, []);

  assert.deepEqual(draft.views[0]?.groups, []);

  const strict = compile(source, true);

  assert.equal(strict.state.status, "invalid");

  assert.ok(
    strict.state.diagnostics.some(
      (diagnostic) =>
        diagnostic.code === "W_VIEW_INVALID" && diagnostic.severity === "error",
    ),
  );
});

void test("unknown selector targets are reported and dropped", () => {
  const source = [
    'graph "G" {',
    '  view "V" {',
    "    include: [{ id: missing }]",
    "    exclude: [{ group: absent }]",
    "  }",
    '  a: service "A"',
    "}",
    "",
  ].join("\n");

  const draft = compile(source);

  assert.equal(draft.state.status, "valid");

  assert.deepEqual(
    draft.state.diagnostics.map((diagnostic) => diagnostic.code),
    ["W_VIEW_INVALID", "W_VIEW_INVALID"],
  );

  assert.deepEqual(draft.views[0]?.include, []);

  assert.deepEqual(draft.views[0]?.exclude, []);
});

void test("duplicate view names are an error and keep the first view", () => {
  const source = [
    'graph "G" {',
    '  view "Same" { }',
    '  view "Same" { }',
    "}",
    "",
  ].join("\n");

  const result = compile(source);

  assert.equal(result.state.status, "invalid");

  assert.ok(
    result.state.diagnostics.some(
      (diagnostic) => diagnostic.code === "E_DUPLICATE_VIEW",
    ),
  );

  assert.equal(result.views.length, 1);
});

void test("view groups report duplicate names, members and relationships", () => {
  const source = [
    'graph "G" {',
    '  view "V" {',
    "    groups: [",
    '      { name: "A", members: [x, x, rel] },',
    '      { name: "A", members: [y] },',
    '      { name: "B", members: [x] }',
    "    ]",
    "  }",
    '  x: service "X"',
    '  y: service "Y"',
    "  rel = x -> y",
    "}",
    "",
  ].join("\n");

  const result = compile(source);

  assert.equal(result.state.status, "valid");

  const codes = result.state.diagnostics.map((diagnostic) => diagnostic.code);

  assert.deepEqual(codes, [
    "W_VIEW_INVALID",
    "W_VIEW_INVALID",
    "W_VIEW_INVALID",
    "W_VIEW_INVALID",
  ]);

  assert.deepEqual(result.views[0]?.groups, [
    { name: "A", members: ["x"] },
    { name: "B", members: ["x"] },
  ]);
});

void test("views can resolve aliases from the scope they are declared in", () => {
  const source = [
    'graph "G" {',
    '  outer: group "Outer" {',
    '    view "Inner" {',
    "      include: [{ id: api }]",
    "    }",
    '    api: service "API"',
    "  }",
    "}",
    "",
  ].join("\n");

  const result = compile(source);

  assert.equal(result.state.status, "valid");

  assert.deepEqual(result.views[0]?.include, [
    { kind: "id", value: "outer.api" },
  ]);
});

void test("an incremental session refreshes views when their text changes", () => {
  const source = [
    'graph "G" {',
    '  view "V" {',
    "    include: [{ type: service }]",
    "  }",
    '  a: service "A"',
    '  b: database "B"',
    "}",
    "",
  ].join("\n");

  const initial = compile(source);
  const session = new CompilerSession(source, { path: PATH });

  const start = source.indexOf("{ type: service }");

  const update = session.update({
    start,
    end: start + "{ type: service }".length,
    newText: "{ type: database }",
  });

  assert.equal(update.views[0]?.include?.[0]?.value, "graph:database");

  assert.deepEqual(
    update.views,
    compile(session.text).views,
    "incremental views must equal a full compile",
  );

  assert.deepEqual(initial.views[0]?.include, [
    { kind: "type", value: "graph:service" },
  ]);
});

void test("selectors can target implicit nodes created by edges", () => {
  const source = [
    'graph "G" {',
    '  view "V" {',
    "    include: [{ id: a }]",
    '    groups: [{ name: "Core", members: [a] }]',
    "  }",
    "  a -> b",
    "}",
    "",
  ].join("\n");

  const result = compile(source);

  assert.equal(result.state.status, "valid");

  assert.deepEqual(result.views[0]?.include, [{ kind: "id", value: "a" }]);

  assert.deepEqual(result.views[0]?.groups, [{ name: "Core", members: ["a"] }]);
});
