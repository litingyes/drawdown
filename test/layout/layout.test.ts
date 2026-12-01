import test from "node:test";
import assert from "node:assert/strict";
import { compileText } from "@drawdown/compiler";
import { layout } from "@drawdown/layout";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import { project, type Direction } from "@drawdown/view";

const registry = createRegistry(builtinVocabularies());

function layoutOf(source: string, direction: Direction = "down") {
  const result = compileText(source, { path: "test.draw" });

  assert.equal(result.state.status, "valid");

  if (result.state.status !== "valid") throw new Error("unreachable");

  return layout(project(result.state.document, { registry, direction }));
}

const CHAIN =
  'graph {\n  a: service "A"\n  b: service "B"\n  c: service "C"\n  a -> b -> c\n}\n';

const NESTED =
  'graph {\n  backend: group "Backend" {\n    api: service "API"\n    db: database "DB"\n    api -> db\n  }\n}\n';

void test("layout is deterministic", () => {
  assert.deepEqual(layoutOf(CHAIN), layoutOf(CHAIN));
});

void test("down direction puts each layer below the previous one", () => {
  const result = layoutOf(CHAIN, "down");
  const byId = new Map(result.nodes.map((node) => [node.id, node]));
  const a = byId.get("a")!;
  const b = byId.get("b")!;
  const c = byId.get("c")!;

  assert.ok(a.y < b.y);

  assert.ok(b.y < c.y);
});

void test("right direction puts each layer to the right", () => {
  const result = layoutOf(CHAIN, "right");
  const byId = new Map(result.nodes.map((node) => [node.id, node]));
  const a = byId.get("a")!;
  const b = byId.get("b")!;
  const c = byId.get("c")!;

  assert.ok(a.x < b.x);

  assert.ok(b.x < c.x);

  assert.equal(a.y, b.y);
});

void test("groups wrap all of their members", () => {
  const result = layoutOf(NESTED);
  const group = result.groups.find((candidate) => candidate.id === "backend");

  assert.ok(group);

  for (const id of ["backend.api", "backend.db"]) {
    const node = result.nodes.find((candidate) => candidate.id === id);

    assert.ok(node);

    assert.ok(group.x <= node.x);

    assert.ok(group.y <= node.y);

    assert.ok(group.x + group.width >= node.x + node.width);

    assert.ok(group.y + group.height >= node.y + node.height);
  }
});

void test("CJK labels are measured wider than Latin labels", () => {
  const result = layoutOf(
    'graph {\n  wide: service "订单处理服务网关"\n  narrow: service "API"\n}\n',
  );

  const byId = new Map(result.nodes.map((node) => [node.id, node]));

  assert.ok(byId.get("wide")!.width > byId.get("narrow")!.width);
});

void test("self edges do not produce infinite points", () => {
  const result = layoutOf('graph {\n  a: service "A"\n  a -> a: "retry"\n}\n');
  const edge = result.edges[0];

  assert.ok(edge);

  assert.ok(edge.points.length >= 3);
});
