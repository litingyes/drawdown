import test from "node:test";
import assert from "node:assert/strict";
import { compileText } from "@drawdown/compiler";
import { layout } from "@drawdown/layout";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import { project, type Direction, type ViewConstraints } from "@drawdown/view";

const registry = createRegistry(builtinVocabularies());

function layoutOf(
  source: string,
  constraints?: ViewConstraints,
  direction: Direction = "right",
) {
  const result = compileText(source, { path: "constraints.draw" });

  assert.equal(result.state.status, "valid");

  if (result.state.status !== "valid") throw new Error("unreachable");

  return layout(
    project(result.state.document, {
      registry,
      direction,
      ...(constraints === undefined ? {} : { constraints }),
    }),
  );
}

function nodeOf(result: ReturnType<typeof layout>, id: string) {
  const node = result.nodes.find((candidate) => candidate.id === id);

  assert.ok(node, `missing node ${id}`);

  return node;
}

const CHAINS = [
  'graph "Chains" {',
  '  a: service "A"',
  '  b: service "B"',
  '  x: service "X"',
  '  y: service "Y"',
  "  a -> b",
  "  x -> y",
  "}",
  "",
].join("\n");

const PATH = [
  'graph "Path" {',
  '  a: service "A"',
  '  b: service "B"',
  '  c: service "C"',
  "  a -> b",
  "  b -> c",
  "}",
  "",
].join("\n");

void test("align puts members on one layer", () => {
  const result = layoutOf(CHAINS, {
    align: [["b", "x"]],
    order: [],
    pin: [],
  });

  assert.equal(nodeOf(result, "b").x, nodeOf(result, "x").x);

  assert.ok(nodeOf(result, "a").x < nodeOf(result, "b").x);

  assert.ok(nodeOf(result, "b").x < nodeOf(result, "y").x);
});

void test("align is stable and deterministic", () => {
  const constraints: ViewConstraints = {
    align: [["b", "x"]],
    order: [],
    pin: [],
  };

  assert.deepEqual(
    layoutOf(CHAINS, constraints),
    layoutOf(CHAINS, constraints),
  );
});

void test("an align group lands on the latest member layer", () => {
  const result = layoutOf(CHAINS, {
    align: [["x", "b"]],
    order: [],
    pin: [],
  });

  assert.equal(nodeOf(result, "x").x, nodeOf(result, "b").x);

  assert.ok(nodeOf(result, "y").x > nodeOf(result, "x").x);
});

void test("align that contradicts a directed path stays deterministic", () => {
  const constraints: ViewConstraints = {
    align: [["a", "c"]],
    order: [],
    pin: [],
  };

  const first = layoutOf(PATH, constraints);

  assert.equal(nodeOf(first, "a").x, nodeOf(first, "c").x);

  assert.deepEqual(first, layoutOf(PATH, constraints));
});

const SIBLINGS = [
  'graph "Siblings" {',
  '  a: service "A"',
  '  b: service "B"',
  '  c: service "C"',
  "}",
  "",
].join("\n");

const EMPTY: ViewConstraints = { align: [], order: [], pin: [] };

void test("order moves the first node before the second inside a layer", () => {
  const result = layoutOf(SIBLINGS, {
    ...EMPTY,
    order: [["c", "a"]],
  });

  assert.ok(nodeOf(result, "c").y < nodeOf(result, "a").y);

  assert.ok(nodeOf(result, "a").y < nodeOf(result, "b").y);
});

void test("order across layers is a no-op", () => {
  assert.deepEqual(
    layoutOf(PATH, { ...EMPTY, order: [["a", "b"]] }),
    layoutOf(PATH),
  );
});

void test("pin puts a node at the start or the end of its layer", () => {
  const result = layoutOf(SIBLINGS, {
    ...EMPTY,
    pin: [
      { id: "c", side: "start" },
      { id: "a", side: "end" },
    ],
  });

  assert.ok(nodeOf(result, "c").y < nodeOf(result, "b").y);

  assert.ok(nodeOf(result, "b").y < nodeOf(result, "a").y);
});

void test("pin wins over order", () => {
  const result = layoutOf(SIBLINGS, {
    ...EMPTY,
    order: [["a", "b"]],
    pin: [{ id: "b", side: "start" }],
  });

  assert.ok(nodeOf(result, "b").y < nodeOf(result, "a").y);
});

void test("pin start follows the cross axis in every direction", () => {
  const up = layoutOf(
    SIBLINGS,
    {
      ...EMPTY,
      pin: [{ id: "c", side: "start" }],
    },
    "up",
  );

  assert.ok(nodeOf(up, "c").x < nodeOf(up, "a").x);

  const left = layoutOf(
    SIBLINGS,
    {
      ...EMPTY,
      pin: [{ id: "c", side: "start" }],
    },
    "left",
  );

  assert.ok(nodeOf(left, "c").y < nodeOf(left, "a").y);
});

void test("order beats the barycenter of real edges", () => {
  const source = [
    'graph "Barycenter" {',
    '  a: service "A"',
    '  y: service "Y"',
    '  b: service "B"',
    '  x: service "X"',
    "  a -> b",
    "  y -> x",
    "}",
    "",
  ].join("\n");

  const base = layoutOf(source);

  assert.ok(nodeOf(base, "b").y < nodeOf(base, "x").y);

  const ordered = layoutOf(source, { ...EMPTY, order: [["x", "b"]] });

  assert.ok(nodeOf(ordered, "x").y < nodeOf(ordered, "b").y);
});

void test("align compacts the empty layers it creates", () => {
  const result = layoutOf(PATH, { ...EMPTY, align: [["a", "c"]] });

  assert.equal(nodeOf(result, "a").x, nodeOf(result, "c").x);

  assert.ok(nodeOf(result, "a").x < nodeOf(result, "b").x);
});

void test("a three-member align group shares one layer", () => {
  const result = layoutOf(
    [
      'graph "Three" {',
      '  a: service "A"',
      '  b: service "B"',
      '  c: service "C"',
      '  d: service "D"',
      "  a -> b",
      "  c -> d",
      "}",
      "",
    ].join("\n"),
    { ...EMPTY, align: [["b", "a", "d"]] },
  );

  assert.equal(nodeOf(result, "a").x, nodeOf(result, "b").x);

  assert.equal(nodeOf(result, "a").x, nodeOf(result, "d").x);

  assert.ok(nodeOf(result, "c").x < nodeOf(result, "a").x);
});
