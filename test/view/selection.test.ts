import test from "node:test";
import assert from "node:assert/strict";
import { compileText } from "@drawdown/compiler";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import {
  project,
  reproject,
  type ViewGroup,
  type ViewProjection,
  type ViewSelector,
} from "@drawdown/view";

const registry = createRegistry(builtinVocabularies());

const BASE = [
  'graph "G" {',
  '  a: service "A" with critical',
  '  b: database "B"',
  '  c: queue "C"',
  '  g: group "Group" {',
  '    d: service "D"',
  '    e: database "E"',
  "  }",
  '  r = a -> b: "read"',
  "  b -> g.d",
  "  g.d -> g.e",
  "  c -> a",
  "}",
  "",
].join("\n");

function documentOf(source: string) {
  const result = compileText(source, { path: "selection.draw" });

  assert.equal(result.state.status, "valid");

  if (result.state.status !== "valid") throw new Error("unreachable");

  return result.state.document;
}

function viewOf(
  options: {
    readonly include?: readonly ViewSelector[];
    readonly exclude?: readonly ViewSelector[];
    readonly groups?: readonly ViewGroup[];
  } = {},
  source = BASE,
) {
  return project(documentOf(source), { registry, ...options });
}

function selectors(...values: ViewSelector[]) {
  return values;
}

function itemCount(view: ViewProjection) {
  return view.nodes.length + view.groups.length + view.edges.length;
}

void test("no selectors keeps the whole document", () => {
  const view = viewOf();

  assert.deepEqual(
    view.nodes.map((node) => node.id),
    ["a", "b", "c", "g.d", "g.e"],
  );

  assert.deepEqual(
    view.groups.map((group) => group.id),
    ["g"],
  );

  assert.deepEqual(
    view.edges.map((edge) => edge.id),
    ["r", "~e:b->g.d", "~e:g.d->g.e", "~e:c->a"],
  );
});

void test("include by type selects the nodes and their ancestor groups", () => {
  const view = viewOf({
    include: selectors({ kind: "type", value: "graph:service" }),
  });

  assert.deepEqual(
    view.nodes.map((node) => node.id),
    ["a", "g.d"],
  );

  assert.deepEqual(
    view.groups.map((group) => group.id),
    ["g"],
  );

  assert.deepEqual(view.groups[0]?.memberIds, ["g.d"]);

  assert.equal(view.edges.length, 0);

  assert.equal(view.nodes.find((node) => node.id === "g.d")?.parentId, "g");

  assert.equal(view.nodes.find((node) => node.id === "a")?.parentId, undefined);
});

void test("a group selector selects the whole subtree", () => {
  const view = viewOf({ include: selectors({ kind: "group", value: "g" }) });

  assert.deepEqual(
    view.nodes.map((node) => node.id),
    ["g.d", "g.e"],
  );

  assert.deepEqual(
    view.edges.map((edge) => edge.id),
    ["~e:g.d->g.e"],
  );
});

void test("selecting a child keeps the ancestor frame", () => {
  const view = viewOf({ include: selectors({ kind: "id", value: "g.d" }) });

  assert.deepEqual(
    view.nodes.map((node) => node.id),
    ["g.d"],
  );

  assert.deepEqual(
    view.groups.map((group) => group.id),
    ["g"],
  );

  assert.equal(view.edges.length, 0);
});

void test("exclude wins and removes a whole container subtree", () => {
  const view = viewOf({ exclude: selectors({ kind: "group", value: "g" }) });

  assert.deepEqual(
    view.nodes.map((node) => node.id),
    ["a", "b", "c"],
  );

  assert.deepEqual(view.groups, []);

  assert.deepEqual(
    view.edges.map((edge) => edge.id),
    ["r", "~e:c->a"],
  );
});

void test("exclude by trait removes matching nodes and dangling edges", () => {
  const view = viewOf({
    exclude: selectors({ kind: "trait", value: "graph:critical" }),
  });

  assert.deepEqual(
    view.nodes.map((node) => node.id),
    ["b", "c", "g.d", "g.e"],
  );

  assert.deepEqual(
    view.edges.map((edge) => edge.id),
    ["~e:b->g.d", "~e:g.d->g.e"],
  );
});

void test("an explicit include list can be empty", () => {
  const view = viewOf({ include: [] });

  assert.deepEqual(view.nodes, []);

  assert.deepEqual(view.groups, []);

  assert.deepEqual(view.edges, []);
});

void test("relationships can be excluded by id or type", () => {
  const byId = viewOf({ exclude: selectors({ kind: "id", value: "r" }) });

  assert.deepEqual(
    byId.edges.map((edge) => edge.id),
    ["~e:b->g.d", "~e:g.d->g.e", "~e:c->a"],
  );

  const byType = viewOf({
    exclude: selectors({ kind: "type", value: "graph:directed-edge" }),
  });

  assert.deepEqual(byType.edges, []);
});

void test("view groups replace containment frames", () => {
  const view = viewOf({
    groups: [
      { name: "Clients", members: ["a", "c"] },
      { name: "Core", members: ["g"] },
    ],
  });

  assert.deepEqual(
    view.nodes.map((node) => node.id),
    ["a", "b", "c", "g.d", "g.e"],
  );

  assert.deepEqual(
    view.groups.map((group) => group.label),
    ["Clients", "Core"],
  );

  assert.deepEqual(
    view.groups.map((group) => group.id),
    ["~vg:View:Clients", "~vg:View:Core"],
  );

  assert.deepEqual(view.groups[0]?.memberIds, ["a", "c"]);

  assert.deepEqual(view.groups[1]?.memberIds, ["g.d", "g.e"]);

  assert.equal(
    view.nodes.find((node) => node.id === "a")?.parentId,
    "~vg:View:Clients",
  );

  assert.equal(view.nodes.find((node) => node.id === "b")?.parentId, undefined);

  assert.equal(
    view.nodes.find((node) => node.id === "g.d")?.parentId,
    "~vg:View:Core",
  );

  assert.equal(
    view.groups.some((group) => group.id === "g"),
    false,
  );
});

void test("a node belongs to the first view group that claims it", () => {
  const view = viewOf({
    groups: [
      { name: "First", members: ["a"] },
      { name: "Second", members: ["a", "b"] },
    ],
  });

  assert.deepEqual(
    view.groups.map((group) => [group.id, group.memberIds]),
    [
      ["~vg:View:First", ["a"]],
      ["~vg:View:Second", ["b"]],
    ],
  );
});

void test("empty view groups are omitted", () => {
  const view = viewOf({
    groups: [{ name: "Empty", members: ["missing"] }],
  });

  assert.deepEqual(view.groups, []);

  assert.equal(view.nodes.length, 5);
});

void test("reprojection reuses common items and reports removals", () => {
  const first = viewOf();

  const excluded = viewOf({
    exclude: selectors({ kind: "type", value: "graph:queue" }),
  });

  const update = reproject(
    documentOf(BASE),
    {
      registry,
      exclude: selectors({ kind: "type", value: "graph:queue" }),
    },
    first,
  );

  assert.deepEqual(update.view, excluded);

  assert.equal(update.removed, 2);

  assert.equal(update.rebuilt, 0);

  assert.equal(update.reused, itemCount(first) - 2);

  const next = reproject(
    documentOf(BASE),
    { registry, exclude: selectors({ kind: "type", value: "graph:queue" }) },
    first,
  );

  assert.deepEqual(next.view, excluded);
});

void test("changing view groups rebuilds only the group frames and node parents", () => {
  const first = viewOf({
    groups: [{ name: "Clients", members: ["a", "c"] }],
  });

  const update = reproject(
    documentOf(BASE),
    { registry, groups: [{ name: "Clients", members: ["a"] }] },
    first,
  );

  assert.equal(update.rebuilt, 2);

  assert.equal(update.removed, 0);

  assert.deepEqual(update.view.groups[0]?.memberIds, ["a"]);

  assert.equal(
    update.view.nodes.find((node) => node.id === "c")?.parentId,
    undefined,
  );
});
