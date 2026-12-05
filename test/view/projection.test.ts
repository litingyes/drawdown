import test from "node:test";
import assert from "node:assert/strict";
import { compileText } from "@drawdown/compiler";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import {
  project,
  reproject,
  type Direction,
  type ViewProjection,
} from "@drawdown/view";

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

function documentOf(source: string) {
  const result = compileText(source, { path: "projection.draw" });

  assert.equal(result.state.status, "valid");

  if (result.state.status !== "valid") throw new Error("unreachable");

  return result.state.document;
}

function viewOf(source: string, direction?: Direction) {
  return project(documentOf(source), {
    registry,
    ...(direction === undefined ? {} : { direction }),
  });
}

function reprojectOf(
  source: string,
  previous?: ViewProjection,
  direction?: Direction,
) {
  return reproject(
    documentOf(source),
    { registry, ...(direction === undefined ? {} : { direction }) },
    previous,
  );
}

function itemCount(view: ViewProjection) {
  return view.nodes.length + view.groups.length + view.edges.length;
}

void test("the first projection rebuilds every item", () => {
  const update = reprojectOf(BASE);

  assert.deepEqual(update.view, viewOf(BASE));

  assert.equal(update.reused, 0);

  assert.equal(update.rebuilt, itemCount(update.view));

  assert.equal(update.removed, 0);
});

void test("an unchanged document reuses every projected object", () => {
  const first = viewOf(BASE);
  const update = reprojectOf(BASE, first);

  assert.deepEqual(update.view, first);

  assert.equal(update.reused, itemCount(first));

  assert.equal(update.rebuilt, 0);

  assert.equal(update.removed, 0);

  assert.equal(
    update.view.nodes.find((node) => node.id === "a"),
    first.nodes.find((node) => node.id === "a"),
  );
});

void test("a trait edit rebuilds only that node", () => {
  const first = viewOf(BASE);
  const source = BASE.replace('service "A"', 'service "A" with critical');
  const update = reprojectOf(source, first);

  assert.deepEqual(update.view, viewOf(source));

  assert.equal(update.rebuilt, 1);

  assert.equal(update.removed, 0);

  assert.equal(update.reused, itemCount(first) - 1);

  assert.equal(
    update.view.nodes.find((node) => node.id === "b"),
    first.nodes.find((node) => node.id === "b"),
  );

  assert.notEqual(
    update.view.nodes.find((node) => node.id === "a"),
    first.nodes.find((node) => node.id === "a"),
  );
});

void test("a type edit rebuilds only that node", () => {
  const first = viewOf(BASE);
  const source = BASE.replace('service "A"', 'database "A"');
  const update = reprojectOf(source, first);

  assert.deepEqual(update.view, viewOf(source));

  assert.equal(update.rebuilt, 1);

  assert.equal(update.removed, 0);
});

void test("an edge label edit rebuilds only that edge", () => {
  const first = viewOf(BASE);
  const source = BASE.replace('"read"', '"load"');
  const update = reprojectOf(source, first);

  assert.deepEqual(update.view, viewOf(source));

  assert.equal(update.rebuilt, 1);

  assert.equal(update.removed, 0);
});

void test("a group label edit rebuilds only that group", () => {
  const first = viewOf(BASE);
  const source = BASE.replace('group "Group"', 'group "Backend"');
  const update = reprojectOf(source, first);

  assert.deepEqual(update.view, viewOf(source));

  assert.equal(update.rebuilt, 1);

  assert.equal(update.removed, 0);
});

void test("adding a group member rebuilds the group and the new node", () => {
  const first = viewOf(BASE);

  const source = BASE.replace(
    '    c: queue "C"\n',
    '    c: queue "C"\n    d: service "D"\n',
  );

  const update = reprojectOf(source, first);

  assert.deepEqual(update.view, viewOf(source));

  assert.equal(update.rebuilt, 2);

  assert.equal(update.removed, 0);

  assert.equal(update.reused, itemCount(first) - 1);
});

void test("adding an element at the front shifts order and rebuilds the items", () => {
  const first = viewOf(BASE);

  const source = BASE.replace(
    '  a: service "A"',
    '  x: service "X"\n  a: service "A"',
  );

  const update = reprojectOf(source, first);

  assert.deepEqual(update.view, viewOf(source));

  assert.equal(update.rebuilt, itemCount(update.view) - 2);

  assert.equal(update.reused, 2);

  assert.equal(update.removed, 0);
});

void test("removing an unreferenced node reports it as removed", () => {
  const source = BASE.replace(
    '  a -> b: "read"',
    '  s: service "S"\n  a -> b: "read"',
  );

  const first = viewOf(source);
  const removed = source.replace('  s: service "S"\n', "");
  const update = reprojectOf(removed, first);

  assert.deepEqual(update.view, viewOf(removed));

  assert.equal(update.removed, 1);

  assert.equal(update.rebuilt, 0);

  assert.equal(update.reused, itemCount(first) - 1);
});

void test("removing an edge reports it as removed", () => {
  const first = viewOf(BASE);
  const source = BASE.replace("  b -> g.c\n", "");
  const update = reprojectOf(source, first);

  assert.deepEqual(update.view, viewOf(source));

  assert.equal(update.removed, 1);

  assert.equal(update.rebuilt, 0);

  assert.equal(update.reused, itemCount(first) - 1);
});

void test("a node that becomes a container changes projection kind", () => {
  const first = viewOf(BASE);
  const source = BASE.replace('a: service "A"', 'a: group "A" {\n  }');
  const update = reprojectOf(source, first);

  assert.deepEqual(update.view, viewOf(source));

  assert.ok(update.view.groups.some((group) => group.id === "a"));

  assert.ok(!update.view.nodes.some((node) => node.id === "a"));

  assert.equal(update.removed, 2);
});

void test("a direction change reuses every item and replaces the header", () => {
  const first = viewOf(BASE);
  const update = reprojectOf(BASE, first, "right");

  assert.deepEqual(update.view, viewOf(BASE, "right"));

  assert.equal(update.view.direction, "right");

  assert.equal(update.reused, itemCount(first));

  assert.equal(update.rebuilt, 0);

  assert.equal(update.removed, 0);
});

void test("constraints drop hidden nodes, short groups and duplicate pins", () => {
  const source = [
    'graph "G" {',
    '  a: service "A"',
    '  b: service "B"',
    '  c: service "C"',
    '  d: service "D"',
    "  a -> b",
    "}",
    "",
  ].join("\n");

  const view = project(documentOf(source), {
    registry,
    include: [
      { kind: "id", value: "a" },
      { kind: "id", value: "b" },
      { kind: "id", value: "c" },
    ],
    constraints: {
      align: [
        ["a", "b", "d"],
        ["c", "d"],
        ["c", "a"],
      ],
      order: [
        ["a", "d"],
        ["c", "a"],
      ],
      pin: [
        { id: "d", side: "start" },
        { id: "c", side: "end" },
      ],
    },
  });

  assert.deepEqual(view.constraints, {
    align: [["a", "b"]],
    order: [["c", "a"]],
    pin: [{ id: "c", side: "end" }],
  });
});

void test("constraints that only reference hidden nodes are omitted", () => {
  const source = [
    'graph "G" {',
    '  a: service "A"',
    '  b: service "B"',
    "}",
    "",
  ].join("\n");

  const view = project(documentOf(source), {
    registry,
    include: [{ kind: "id", value: "a" }],
    constraints: {
      align: [["b", "a"]],
      order: [["b", "a"]],
      pin: [{ id: "b", side: "start" }],
    },
  });

  assert.equal(view.constraints, undefined);
});

void test("a constraints-only change reuses every item and replaces the header", () => {
  const first = viewOf(BASE);

  const update = reproject(
    documentOf(BASE),
    {
      registry,
      constraints: {
        align: [["a", "b"]],
        order: [["b", "g.c"]],
        pin: [{ id: "b", side: "end" }],
      },
    },
    first,
  );

  assert.deepEqual(update.view.constraints, {
    align: [["a", "b"]],
    order: [["b", "g.c"]],
    pin: [{ id: "b", side: "end" }],
  });

  assert.equal(update.reused, itemCount(first));

  assert.equal(update.rebuilt, 0);

  assert.equal(update.removed, 0);
});

void test("projected groups carry their layout kind", () => {
  const containment = viewOf(BASE);
  const container = containment.groups.find((group) => group.id === "g");

  assert.equal(container?.kind, "containment");

  const grouped = project(documentOf(BASE), {
    registry,
    groups: [{ name: "Nodes", members: ["a", "b"] }],
  });

  assert.equal(grouped.groups.length, 1);

  assert.equal(grouped.groups[0]?.kind, "view");

  assert.equal(grouped.groups[0]?.parentId, undefined);
});
