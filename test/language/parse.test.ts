import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createSourceFile } from "@drawdown/core";
import { parse } from "@drawdown/language";

function readExample(relative: string) {
  return readFileSync(
    new URL(`../../examples/${relative}`, import.meta.url),
    "utf8",
  );
}

function parseText(text: string) {
  return parse(createSourceFile(text, "test.draw"));
}

void test("benchmark documents 01-04 parse without diagnostics", () => {
  for (const name of [
    "benchmark/01-simple.draw",
    "benchmark/02-complex-node.draw",
    "benchmark/03-nested.draw",
    "benchmark/04-relations.draw",
  ]) {
    const result = parseText(readExample(name));

    assert.deepEqual(
      result.diagnostics.map((diagnostic) => diagnostic.message),
      [],
      `${name} should parse cleanly`,
    );

    assert.ok(result.ast.graph, `${name} should have a graph`);
  }
});

void test("an incomplete document still yields a graph and diagnostics", () => {
  const result = parseText(readExample("benchmark/05-incomplete.draw"));

  assert.ok(result.ast.graph);

  assert.ok(
    result.diagnostics.some(
      (diagnostic) => diagnostic.code === "E_UNCLOSED_BLOCK",
    ),
  );
});

void test("edge declarations accept trait clauses", () => {
  const result = parseText(
    'graph {\n  a -> b: "calls" with critical, externally-visible @note { weight: 2 }\n}\n',
  );

  assert.deepEqual(result.diagnostics, []);

  const edge = result.ast.graph?.body[0];

  assert.equal(edge?.kind, "edge");

  if (edge?.kind === "edge") {
    assert.deepEqual(edge.traits, ["critical", "externally-visible"]);

    assert.equal(edge.label, "calls");

    assert.equal(edge.metadata.length, 1);
  }
});

void test("trait clauses accept qualified names", () => {
  const result = parseText(
    'graph {\n  a: service "A" with demo.audited, critical\n}\n',
  );

  assert.deepEqual(result.diagnostics, []);

  const node = result.ast.graph?.body[0];

  assert.equal(node?.kind, "node");

  if (node?.kind === "node") {
    assert.deepEqual(node.traits, ["demo.audited", "critical"]);
  }
});

void test("a chain cannot carry a label", () => {
  const result = parseText('graph {\n  a -> b -> c: "x"\n}\n');

  assert.ok(
    result.diagnostics.some(
      (diagnostic) => diagnostic.code === "E_CHAIN_LABEL",
    ),
  );
});

void test("reserved words cannot be used as aliases", () => {
  const result = parseText('graph {\n  view: service "V"\n}\n');

  assert.ok(
    result.diagnostics.some(
      (diagnostic) => diagnostic.code === "E_RESERVED_WORD",
    ),
  );
});

void test("unterminated strings are reported", () => {
  const result = parseText('graph {\n  a: service "A\n}\n');

  assert.ok(
    result.diagnostics.some(
      (diagnostic) => diagnostic.code === "E_UNTERMINATED_STRING",
    ),
  );
});

void test("comments attach to the following declaration", () => {
  const result = parseText(
    'graph {\n  // the entry point\n  api: service "API"\n}\n',
  );

  const node = result.ast.graph?.body[0];

  assert.equal(node?.kind, "node");

  assert.deepEqual(node?.leadingComments, ["// the entry point"]);
});

void test("recovery keeps sibling statements after a broken property block", () => {
  const result = parseText(
    'graph {\n  a: service "A" {\n    tags: [x,\n  }\n  b: service "B"\n}\n',
  );

  assert.ok(result.diagnostics.length > 0);

  const graph = result.ast.graph;

  assert.ok(graph);

  const kinds = graph.body.map((statement) => statement.kind);

  assert.deepEqual(kinds, ["node", "node"]);
});

void test("nested groups and qualified names parse", () => {
  const result = parseText(
    'graph {\n  backend: group "Backend" {\n    api: service "API"\n    db: database "DB"\n    api -> db\n  }\n  client -> backend.api\n}\n',
  );

  assert.deepEqual(result.diagnostics, []);

  const group = result.ast.graph?.body[0];

  assert.equal(group?.kind, "group");

  if (group?.kind === "group") {
    assert.equal(group.body.length, 3);
  }

  const edge = result.ast.graph?.body[1];

  assert.equal(edge?.kind, "edge");

  if (edge?.kind === "edge") {
    assert.deepEqual(edge.to.parts, ["backend", "api"]);
  }
});
