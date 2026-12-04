import test from "node:test";
import assert from "node:assert/strict";
import { compileText } from "@drawdown/compiler";
import { layout, relayout, type LayoutOptions } from "@drawdown/layout";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import { project, type Direction, type ViewConstraints } from "@drawdown/view";

const registry = createRegistry(builtinVocabularies());

const BASE = [
  'graph "G" {',
  '  a: service "A"',
  '  b: database "B"',
  '  g: group "Group" {',
  '    c: queue "C"',
  "  }",
  '  a -> b: "read"',
  "  b -> g.c",
  "}",
  "",
].join("\n");

function viewOf(
  source: string,
  direction?: Direction,
  constraints?: ViewConstraints,
) {
  const result = compileText(source, { path: "incremental.draw" });

  assert.equal(result.state.status, "valid");

  if (result.state.status !== "valid") throw new Error("unreachable");

  return project(result.state.document, {
    registry,
    ...(direction === undefined ? {} : { direction }),
    ...(constraints === undefined ? {} : { constraints }),
  });
}

function firstState(source: string, options?: LayoutOptions) {
  return relayout(viewOf(source), undefined, options).state;
}

function assertReused(source: string, edited: string, options?: LayoutOptions) {
  const first = firstState(source, options);
  const update = relayout(viewOf(edited), first, options);

  assert.equal(update.geometry, "reused");

  assert.deepEqual(update.state.layout, layout(viewOf(edited), options));

  return update;
}

function assertRecomputed(
  source: string,
  edited: string,
  options?: LayoutOptions,
) {
  const first = firstState(source, options);
  const update = relayout(viewOf(edited), first, options);

  assert.equal(update.geometry, "recomputed");

  assert.deepEqual(update.state.layout, layout(viewOf(edited), options));

  return update;
}

void test("a cold relayout equals the layout entry point", () => {
  const update = relayout(viewOf(BASE), undefined);
  const expected = layout(viewOf(BASE));

  assert.equal(update.geometry, "recomputed");

  assert.deepEqual(update.state.layout, expected);
});

void test("an unchanged view reuses geometry", () => {
  const first = firstState(BASE);
  const update = relayout(viewOf(BASE), first);

  assert.equal(update.geometry, "reused");

  assert.deepEqual(update.state.layout, first.layout);
});

void test("metadata-only changes reuse geometry", () => {
  assertReused(BASE, BASE.replace('service "A"', 'service "A" with critical'));

  assertReused(BASE, BASE.replace('service "A"', 'database "A"'));

  assertReused(BASE, BASE.replace('"read"', '"load"'));

  assertReused(BASE, BASE.replace('group "Group"', 'group "Backend"'));
});

void test("a node label change recomputes geometry", () => {
  assertRecomputed(BASE, BASE.replace('service "A"', 'service "A longer"'));
});

void test("structural changes recompute geometry", () => {
  assertRecomputed(
    BASE,
    BASE.replace('  a: service "A"', '  x: service "X"\n  a: service "A"'),
  );

  assertRecomputed(BASE, BASE.replace('  a -> b: "read"\n', ""));
});

void test("a direction change recomputes geometry", () => {
  const first = firstState(BASE);
  const update = relayout(viewOf(BASE), first, { direction: "right" });

  assert.equal(update.geometry, "recomputed");

  assert.equal(update.state.layout.direction, "right");

  assert.deepEqual(
    update.state.layout,
    layout(viewOf(BASE), { direction: "right" }),
  );
});

void test("changed layout options are never hidden by an old state", () => {
  const first = firstState(BASE, { nodeGap: 40 });
  const update = relayout(viewOf(BASE), first, { nodeGap: 80 });

  assert.equal(update.geometry, "recomputed");

  assert.deepEqual(update.state.layout, layout(viewOf(BASE), { nodeGap: 80 }));
});

void test("theme geometry tokens are part of the geometry key", () => {
  const first = firstState(BASE);

  const update = relayout(viewOf(BASE), first, {
    fontSize: 20,
    minNodeWidth: 200,
    nodeHeight: 80,
  });

  assert.equal(update.geometry, "recomputed");

  assert.deepEqual(
    update.state.layout,
    layout(viewOf(BASE), {
      fontSize: 20,
      minNodeWidth: 200,
      nodeHeight: 80,
    }),
  );

  const node = update.state.layout.nodes.find(
    (candidate) => candidate.id === "a",
  );

  assert.ok(node);

  assert.equal(node.height, 80);

  assert.ok(node.width >= 200);
});

void test("an edge label appearing later keeps geometry and adds a label point", () => {
  const source = [
    'graph "G" {',
    '  a: service "A"',
    '  b: database "B"',
    "  a -> b",
    "}",
    "",
  ].join("\n");

  const edited = source.replace("  a -> b", '  a -> b: "read"');
  const update = assertReused(source, edited);

  const edge = update.state.layout.edges.find(
    (candidate) => candidate.source === "a",
  );

  assert.ok(edge);

  assert.ok(edge.labelPoint);
});

void test("nested and empty groups rematerialize exactly", () => {
  const source = [
    "graph {",
    '  outer: group "Outer" {',
    '    inner: group "Inner" {',
    "    }",
    "  }",
    '  a: service "A"',
    '  a -> a: "self"',
    "}",
    "",
  ].join("\n");

  const edited = source.replace('group "Outer"', 'group "Outer 2"');
  const update = assertReused(source, edited);
  const edge = update.state.layout.edges[0];

  assert.ok(edge);

  assert.ok(edge.points.length >= 3);
});

void test("a constraint change recomputes geometry", () => {
  const align: ViewConstraints = {
    align: [["a", "b"]],
    order: [],
    pin: [],
  };

  const first = firstState(BASE);
  const update = relayout(viewOf(BASE, undefined, align), first);

  assert.equal(update.geometry, "recomputed");

  assert.deepEqual(update.state.layout, layout(viewOf(BASE, undefined, align)));

  assert.notDeepEqual(update.state.layout, first.layout);
});

void test("unchanged constraints reuse geometry", () => {
  const align: ViewConstraints = {
    align: [["a", "b"]],
    order: [["a", "b"]],
    pin: [{ id: "b", side: "end" }],
  };

  const first = firstState(BASE, undefined);
  const constrained = relayout(viewOf(BASE, undefined, align), first).state;
  const update = relayout(viewOf(BASE, undefined, align), constrained);

  assert.equal(update.geometry, "reused");

  assert.deepEqual(update.state.layout, constrained.layout);
});
