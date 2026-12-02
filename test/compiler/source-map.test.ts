import test from "node:test";
import assert from "node:assert/strict";
import { compileText } from "@drawdown/compiler";

const SOURCE = [
  'graph "G" {',
  '  root: service "Root"',
  '  backend: group "Backend" {',
  '    api: service "API" { id: "api-id" }',
  "    api -> root",
  "  }",
  "  start -> backend.api",
  "  start -> mid -> backend.api",
  '  flow = start -> root: "flow"',
  '  start -> root { id: "explicit-rel" }',
  "}",
  "",
].join("\n");

function locationsOf() {
  const result = compileText(SOURCE, { path: "map.draw" });

  assert.equal(
    result.state.status,
    "valid",
    result.state.diagnostics.map((diagnostic) => diagnostic.message).join("; "),
  );

  if (result.state.status !== "valid") throw new Error("unreachable");

  return result;
}

void test("locations map elements to declarations, scopes and explicit ids", () => {
  const result = locationsOf();
  const api = result.locations.get("api-id");

  assert.equal(api?.kind, "element");

  assert.equal(api?.declarationKind, "node");

  assert.deepEqual(api?.scope, ["backend"]);

  assert.equal(api?.alias, "api");

  assert.equal(api?.explicitId, "api-id");

  assert.equal(api?.parentId, "backend");

  assert.ok(api?.statementSpan);

  const backend = result.locations.get("backend");

  assert.equal(backend?.declarationKind, "group");

  assert.deepEqual(backend?.scope, []);

  assert.equal(backend?.parentId, undefined);

  const root = result.locations.get("root");

  assert.equal(root?.declarationKind, "node");

  assert.equal(root?.explicitId, undefined);
});

void test("locations record implicit elements without a statement", () => {
  const result = locationsOf();
  const start = result.locations.get("start");

  assert.equal(start?.kind, "element");

  assert.equal(start?.declarationKind, "implicit");

  assert.equal(start?.statementSpan, undefined);

  assert.equal(start?.alias, "start");

  const mid = result.locations.get("mid");

  assert.equal(mid?.declarationKind, "implicit");
});

void test("locations cover named, anonymous and explicit relationships", () => {
  const result = locationsOf();
  const flow = result.locations.get("flow");

  assert.equal(flow?.kind, "relationship");

  assert.equal(flow?.declarationKind, "edge");

  assert.equal(flow?.alias, "flow");

  const explicit = result.locations.get("explicit-rel");

  assert.equal(explicit?.declarationKind, "edge");

  assert.equal(explicit?.explicitId, "explicit-rel");

  assert.equal(explicit?.anonymous, undefined);

  const anonymous = result.locations.get("~e:start->api-id");

  assert.equal(anonymous?.declarationKind, "edge");

  assert.equal(anonymous?.alias, "");

  assert.deepEqual(anonymous?.anonymous, {
    base: "~e:start->api-id",
    index: 0,
  });
});

void test("chain links share the chain statement and record their index", () => {
  const result = locationsOf();
  const first = result.locations.get("~e:start->mid");
  const second = result.locations.get("~e:mid->api-id");

  assert.ok(first?.chain);

  assert.ok(second?.chain);

  assert.deepEqual(first.chain, { linkIndex: 0, linkCount: 2 });

  assert.deepEqual(second.chain, { linkIndex: 1, linkCount: 2 });

  assert.deepEqual(first.statementSpan, second.statementSpan);

  assert.notDeepEqual(first.span, second.span);
});

void test("locations are attached to every relationship in the document", () => {
  const result = locationsOf();

  if (result.state.status !== "valid") throw new Error("unreachable");

  const relationships = Object.keys(
    result.state.document.models["main"]!.relationships,
  );

  for (const id of relationships) {
    assert.ok(result.locations.get(id), `missing location for ${id}`);
  }
});

void test("references map every endpoint to the object it resolved to", () => {
  const result = locationsOf();

  const references = result.references.map((reference) => ({
    text: SOURCE.slice(reference.span.start, reference.span.end),
    targetId: reference.targetId,
    statement: SOURCE.slice(
      reference.statementSpan.start,
      reference.statementSpan.end,
    ),
  }));

  assert.deepEqual(references, [
    { text: "api", targetId: "api-id", statement: "api -> root" },
    { text: "root", targetId: "root", statement: "api -> root" },
    {
      text: "start",
      targetId: "start",
      statement: "start -> backend.api",
    },
    {
      text: "backend.api",
      targetId: "api-id",
      statement: "start -> backend.api",
    },
    {
      text: "start",
      targetId: "start",
      statement: "start -> mid -> backend.api",
    },
    {
      text: "mid",
      targetId: "mid",
      statement: "start -> mid -> backend.api",
    },
    {
      text: "backend.api",
      targetId: "api-id",
      statement: "start -> mid -> backend.api",
    },
    {
      text: "start",
      targetId: "start",
      statement: 'flow = start -> root: "flow"',
    },
    {
      text: "root",
      targetId: "root",
      statement: 'flow = start -> root: "flow"',
    },
    {
      text: "start",
      targetId: "start",
      statement: 'start -> root { id: "explicit-rel" }',
    },
    {
      text: "root",
      targetId: "root",
      statement: 'start -> root { id: "explicit-rel" }',
    },
  ]);
});

void test("unresolved dotted references are not recorded", () => {
  const result = compileText('graph {\n  a: service "A"\n  a -> b.c\n}\n', {
    path: "draft.draw",
  });

  assert.equal(result.state.status, "incomplete");

  assert.deepEqual(
    result.references.map((reference) => reference.targetId),
    ["a"],
  );
});
