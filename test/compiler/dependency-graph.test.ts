import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CompilerSession } from "@drawdown/compiler";

const PATH = "graph.draw";

function readExample(relative: string) {
  return readFileSync(
    new URL(`../../examples/${relative}`, import.meta.url),
    "utf8",
  );
}

void test("the session graph exposes containment and relationship dependencies", () => {
  const session = new CompilerSession(readExample("order-system.draw"), {
    path: PATH,
  });

  const graph = session.graph;

  assert.deepEqual(graph.dependenciesOf("backend.api"), ["backend"]);

  assert.deepEqual(graph.dependenciesOf("~e:web->backend.api"), [
    "web",
    "backend.api",
  ]);

  assert.deepEqual(graph.dependentsOf("backend"), [
    "backend.api",
    "backend.worker",
    "backend.db",
  ]);

  assert.deepEqual(graph.dependentsOf("backend.api"), [
    "~e:web->backend.api",
    "~e:backend.api->backend.db",
    "~e:backend.api->backend.worker",
  ]);

  assert.deepEqual(graph.scopeOf("backend.api"), ["backend"]);

  assert.deepEqual(graph.scopeOf("customer"), []);
});

void test("annotations depend on their targets", () => {
  const text = [
    'graph "G" {',
    '  api: service "API" @deprecated("use v2")',
    '  db: database "DB"',
    "  api -> db",
    "}",
    "",
  ].join("\n");

  const graph = new CompilerSession(text, { path: PATH }).graph;

  assert.deepEqual(graph.dependenciesOf("~ann:api#0"), ["api"]);

  assert.deepEqual(graph.dependentsOf("api"), ["~e:api->db", "~ann:api#0"]);

  assert.deepEqual(graph.scopeOf("~ann:api#0"), []);
});

void test("implicit nodes are queryable and unknown ids are empty", () => {
  const text = ['graph "G" {', "  a -> b", "}", ""].join("\n");
  const graph = new CompilerSession(text, { path: PATH }).graph;

  assert.deepEqual(graph.dependenciesOf("a"), []);

  assert.deepEqual(graph.dependentsOf("a"), ["~e:a->b"]);

  assert.deepEqual(graph.dependenciesOf("missing"), []);

  assert.deepEqual(graph.dependentsOf("missing"), []);

  assert.deepEqual(graph.scopeOf("missing"), []);
});

void test("the graph follows the current draft after an update", () => {
  const text = [
    'graph "G" {',
    '  api: service "API"',
    '  db: database "DB"',
    "  api -> db",
    "}",
    "",
  ].join("\n");

  const session = new CompilerSession(text, { path: PATH });
  const before = session.graph;
  const start = text.indexOf('  db: database "DB"');

  session.update({
    start,
    end: start,
    newText: '  cache: database "Cache"\n  api -> cache\n',
  });

  const after = session.graph;

  assert.notEqual(after, before);

  assert.deepEqual(after.dependenciesOf("~e:api->cache"), ["api", "cache"]);

  assert.deepEqual(after.dependentsOf("api"), ["~e:api->cache", "~e:api->db"]);

  assert.deepEqual(after.scopeOf("cache"), []);
});
