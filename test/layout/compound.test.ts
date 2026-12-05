import assert from "node:assert/strict";
import test from "node:test";
import { compileText } from "@drawdown/compiler";
import {
  layout,
  relayout,
  type LayoutGroup,
  type LayoutNode,
  type LayoutResult,
  type Rect,
} from "@drawdown/layout";
import { present } from "@drawdown/pipeline";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import {
  project,
  type Direction,
  type ViewConstraints,
  type ViewProjection,
} from "@drawdown/view";

const registry = createRegistry(builtinVocabularies());

const INTERLEAVED = [
  'graph "Interleaved" {',
  '  view "Wide" {',
  "    direction: right",
  "  }",
  '  ga: group "A" {',
  '    a: service "A"',
  '    c: service "C"',
  "  }",
  '  gb: group "B" {',
  '    b: service "B"',
  "  }",
  "  ga.a -> gb.b -> ga.c",
  "}",
  "",
].join("\n");

const NESTED = [
  'graph "Nested" {',
  '  view "Wide" {',
  "    direction: right",
  "  }",
  '  client: application "Client"',
  '  platform: group "Platform" {',
  '    edge: group "Edge" {',
  '      gateway: service "Gateway"',
  "    }",
  '    core: group "Core" {',
  '      api: service "API"',
  '      db: database "Primary DB"',
  "    }",
  "    edge.gateway -> core.api",
  "    core.api -> core.db",
  "  }",
  "  client -> platform.edge.gateway",
  "}",
  "",
].join("\n");

const CHAIN_IN_GROUP = [
  'graph "Chain" {',
  '  g: group "G" {',
  '    a: service "A"',
  '    b: service "B"',
  '    c: service "C"',
  "    a -> b",
  "    b -> c",
  "  }",
  "}",
  "",
].join("\n");

const SIBLINGS_IN_GROUP = [
  'graph "Siblings" {',
  '  g: group "G" {',
  '    a: service "A"',
  '    b: service "B"',
  '    c: service "C"',
  "    a -> b",
  "  }",
  "}",
  "",
].join("\n");

const TWO_GROUPS = [
  'graph "Two" {',
  '  g: group "G" {',
  '    a: service "A"',
  "  }",
  '  h: group "H" {',
  '    b: service "B"',
  "  }",
  "  g.a -> h.b",
  "}",
  "",
].join("\n");

const EMPTY_CONTAINER = [
  'graph "Empty" {',
  '  g: group "G" {',
  "  }",
  '  a: service "A"',
  "}",
  "",
].join("\n");

const EMPTY_NESTED = [
  'graph "Empty nested" {',
  '  outer: group "Outer" {',
  '    inner: group "Inner" {',
  "    }",
  "  }",
  "}",
  "",
].join("\n");

const SINGLE_CONTAINER = [
  'graph "Grouped" {',
  '  g: group "G" {',
  '    a: service "A"',
  "  }",
  "}",
  "",
].join("\n");

const SELF_LOOP = [
  'graph "Self" {',
  '  g: group "G" {',
  '    a: service "A"',
  "    a -> a",
  "  }",
  "}",
  "",
].join("\n");

const LAYER_GROUPS = [
  'graph "Layers" {',
  '  view "Layers" {',
  "    direction: right",
  "    groups: [",
  '      { name: "Clients", members: [mobile, admin] },',
  '      { name: "Services", members: [api, orders] },',
  '      { name: "Storage", members: [db, cache] }',
  "    ]",
  "  }",
  '  mobile: application "Mobile"',
  '  admin: application "Admin"',
  '  api: service "API Gateway"',
  '  orders: service "Orders"',
  '  db: database "Primary DB"',
  '  cache: database "Cache"',
  "  mobile -> api",
  "  admin -> api",
  "  api -> orders",
  "  orders -> db",
  "  orders -> cache",
  "}",
  "",
].join("\n");

function documentOf(source: string) {
  const compiled = compileText(source, { path: "compound.draw" });

  assert.equal(compiled.state.status, "valid");

  if (compiled.state.status !== "valid") throw new Error("unreachable");

  return compiled.state.document;
}

function viewOf(
  source: string,
  direction: Direction = "right",
  constraints?: ViewConstraints,
) {
  return project(documentOf(source), {
    registry,
    direction,
    ...(constraints === undefined ? {} : { constraints }),
  });
}

function layoutOf(
  source: string,
  direction: Direction = "right",
  constraints?: ViewConstraints,
) {
  return layout(viewOf(source, direction, constraints));
}

function nodeOf(result: LayoutResult, id: string) {
  const node = result.nodes.find((candidate) => candidate.id === id);

  assert.ok(node, `missing node ${id}`);

  return node;
}

function groupOf(result: LayoutResult, id: string) {
  const group = result.groups.find((candidate) => candidate.id === id);

  assert.ok(group, `missing group ${id}`);

  return group;
}

function inside(outer: Rect, inner: Rect) {
  return (
    outer.x <= inner.x &&
    outer.y <= inner.y &&
    outer.x + outer.width >= inner.x + inner.width &&
    outer.y + outer.height >= inner.y + inner.height
  );
}

function overlaps(first: Rect, second: Rect) {
  return (
    first.x < second.x + second.width &&
    second.x < first.x + first.width &&
    first.y < second.y + second.height &&
    second.y < first.y + first.height
  );
}

function onBoundary(
  rect: Rect,
  point: { readonly x: number; readonly y: number },
) {
  const onX = point.x === rect.x || point.x === rect.x + rect.width;
  const onY = point.y === rect.y || point.y === rect.y + rect.height;

  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height &&
    (onX || onY)
  );
}

function presentationOf(source: string, view: string) {
  const compiled = compileText(source, { path: "compound.draw" });

  assert.equal(compiled.state.status, "valid");

  const presented = present(compiled, { registry, view });

  assert.equal(presented.status, "rendered");

  if (presented.status !== "rendered") throw new Error("unreachable");

  return presented;
}

void test("a single-member container keeps its V1.5 frame size", () => {
  const result = layoutOf(SINGLE_CONTAINER);

  const group = groupOf(result, "g");
  const node = nodeOf(result, "g.a");

  assert.equal(group.width, 168);

  assert.equal(group.height, 122);

  assert.equal(node.x, group.x + 24);

  assert.equal(node.y, group.y + 26 + 24);

  assert.ok(inside(group, node));
});

void test("interleaved containers become blocks and never overlap", () => {
  const result = layoutOf(INTERLEAVED);
  const first = groupOf(result, "ga");
  const second = groupOf(result, "gb");

  assert.ok(!overlaps(first, second));

  assert.ok(inside(first, nodeOf(result, "ga.a")));

  assert.ok(inside(first, nodeOf(result, "ga.c")));

  assert.ok(inside(second, nodeOf(result, "gb.b")));
});

void test("a container frame never contains a foreign node", () => {
  const result = layoutOf(INTERLEAVED);

  const members = new Map([
    ["ga", new Set(["ga.a", "ga.c"])],
    ["gb", new Set(["gb.b"])],
  ]);

  for (const group of result.groups) {
    const claimed = members.get(group.id) ?? new Set<string>();

    for (const node of result.nodes) {
      if (claimed.has(node.id)) continue;

      assert.ok(
        !inside(group, node),
        `${group.id} contains foreign node ${node.id}`,
      );
    }
  }
});

void test("nested containers contain their interiors and stay disjoint", () => {
  const result = layoutOf(NESTED);
  const platform = groupOf(result, "platform");
  const edge = groupOf(result, "platform.edge");
  const core = groupOf(result, "platform.core");

  assert.equal(platform.depth, 0);

  assert.equal(edge.depth, 1);

  assert.equal(core.depth, 1);

  assert.ok(inside(platform, edge));

  assert.ok(inside(platform, core));

  assert.ok(!overlaps(edge, core));

  assert.ok(inside(edge, nodeOf(result, "platform.edge.gateway")));

  assert.ok(inside(core, nodeOf(result, "platform.core.api")));

  assert.ok(inside(core, nodeOf(result, "platform.core.db")));

  assert.ok(inside(platform, nodeOf(result, "platform.core.db")));

  assert.ok(
    !inside(platform, nodeOf(result, "client")),
    "a root node is not inside a container",
  );
});

void test("direction applies inside a container", () => {
  const horizontal = layoutOf(CHAIN_IN_GROUP, "right");
  const chain = ["a", "b", "c"].map((id) => nodeOf(horizontal, `g.${id}`));

  assert.ok(chain[0]!.x < chain[1]!.x);

  assert.ok(chain[1]!.x < chain[2]!.x);

  assert.equal(chain[0]!.y, chain[1]!.y);

  const reversed = layoutOf(CHAIN_IN_GROUP, "left");

  assert.ok(nodeOf(reversed, "g.a").x > nodeOf(reversed, "g.b").x);

  assert.ok(nodeOf(reversed, "g.b").x > nodeOf(reversed, "g.c").x);

  const vertical = layoutOf(CHAIN_IN_GROUP, "down");

  assert.ok(nodeOf(vertical, "g.a").y < nodeOf(vertical, "g.b").y);

  assert.ok(nodeOf(vertical, "g.b").y < nodeOf(vertical, "g.c").y);

  assert.equal(nodeOf(vertical, "g.a").x, nodeOf(vertical, "g.b").x);

  const upward = layoutOf(CHAIN_IN_GROUP, "up");

  assert.ok(nodeOf(upward, "g.a").y > nodeOf(upward, "g.b").y);

  for (const result of [horizontal, reversed, vertical, upward]) {
    const group = groupOf(result, "g");

    for (const node of result.nodes) assert.ok(inside(group, node));
  }
});

void test("constraints apply at the scope that owns their nodes", () => {
  const aligned = layoutOf(SIBLINGS_IN_GROUP, "right", {
    align: [["g.a", "g.c"]],
    order: [],
    pin: [],
  });

  assert.equal(nodeOf(aligned, "g.a").x, nodeOf(aligned, "g.c").x);

  const ordered = layoutOf(SIBLINGS_IN_GROUP, "right", {
    align: [],
    order: [["g.c", "g.a"]],
    pin: [],
  });

  assert.ok(nodeOf(ordered, "g.c").y < nodeOf(ordered, "g.a").y);

  const pinned = layoutOf(SIBLINGS_IN_GROUP, "right", {
    align: [],
    order: [],
    pin: [{ id: "g.c", side: "start" }],
  });

  assert.ok(nodeOf(pinned, "g.c").y < nodeOf(pinned, "g.a").y);
});

void test("constraints spanning scopes are ignored", () => {
  const plain = layoutOf(TWO_GROUPS);

  const constrained = layoutOf(TWO_GROUPS, "right", {
    align: [["g.a", "h.b"]],
    order: [["h.b", "g.a"]],
    pin: [{ id: "g.a", side: "end" }],
  });

  assert.deepEqual(constrained, plain);
});

void test("an empty container reserves no space", () => {
  const result = layoutOf(EMPTY_CONTAINER);

  assert.deepEqual(result.groups, []);

  assert.equal(nodeOf(result, "a").x, 40);

  assert.equal(result.width, 200);

  const nested = layoutOf(EMPTY_NESTED);

  assert.deepEqual(nested.groups, []);

  assert.equal(nested.width, 80);

  assert.equal(nested.height, 80);
});

void test("cross-container edges route between nodes, not blocks", () => {
  const result = layoutOf(INTERLEAVED);

  const edge = result.edges.find(
    (candidate) => candidate.source === "ga.a" && candidate.target === "gb.b",
  );

  assert.ok(edge);

  const source = nodeOf(result, "ga.a");
  const target = nodeOf(result, "gb.b");
  const first = edge.points[0];
  const last = edge.points[edge.points.length - 1];

  assert.ok(first && last);

  assert.ok(onBoundary(source, first));

  assert.ok(onBoundary(target, last));

  assert.equal(result.edges.length, 2);
});

void test("compound layout is deterministic", () => {
  assert.deepEqual(layoutOf(NESTED), layoutOf(NESTED));
});

void test("view groups stay flat overlays", () => {
  const presented = presentationOf(LAYER_GROUPS, "Layers");

  assert.ok(presented.view.groups.every((group) => group.kind === "view"));

  assert.equal(presented.view.groups.length, 3);

  assert.equal(presented.layout.groups.length, 3);

  for (const group of presented.layout.groups) assert.equal(group.depth, 0);

  const clients = presented.view.groups[0];

  assert.ok(clients);

  const frame = groupOf(presented.layout, clients.id);

  const members = presented.view.nodes.filter(
    (node) => node.parentId === clients.id,
  );

  assert.equal(members.length, 2);

  for (const node of members) {
    assert.ok(inside(frame, nodeOf(presented.layout, node.id)));
  }

  const tallest = Math.max(
    ...members.map((node) => nodeOf(presented.layout, node.id).height),
  );

  assert.ok(
    frame.height > tallest,
    "a view group frame spans its members instead of sizing a block",
  );
});

void test("semantic containers are projected as containment groups", () => {
  const view = viewOf(NESTED);

  assert.ok(view.groups.length >= 3);

  assert.ok(view.groups.every((group) => group.kind === "containment"));
});

void test("group labels do not cover nodes", () => {
  const presented = presentationOf(NESTED, "Wide");

  const labels = presented.scene.objects.filter((object) =>
    object.id.startsWith("group-label:"),
  );

  const shapes = presented.scene.objects.filter((object) =>
    object.id.startsWith("node:"),
  );

  assert.ok(labels.length > 0);

  for (const label of labels) {
    for (const shape of shapes) {
      if (shape.id === label.id) continue;

      assert.ok(
        !overlaps(label.bounds, shape.bounds),
        `${label.id} covers ${shape.id}`,
      );
    }
  }
});

void test("a compound relayout equals a cold layout", () => {
  const base = layoutOf(NESTED);
  const first = relayout(viewOf(NESTED)).state;

  const reused = relayout(
    viewOf(
      NESTED.replace(
        'api: service "API"',
        'api: service "API" { timeout: 30 }',
      ),
    ),
    first,
  );

  assert.equal(reused.geometry, "reused");

  assert.deepEqual(reused.state.layout, base);

  const renamed = NESTED.replace(
    'api: service "API"',
    'api: service "Order API"',
  );

  const recomputed = relayout(viewOf(renamed), first);

  assert.equal(recomputed.geometry, "recomputed");

  assert.deepEqual(recomputed.state.layout, layoutOf(renamed));

  const grown = NESTED.replace(
    '      api: service "API"',
    '      api: service "API"\n      cache: database "Cache"',
  );

  const added = relayout(viewOf(grown), first);

  assert.equal(added.geometry, "recomputed");

  assert.deepEqual(added.state.layout, layoutOf(grown));
});

void test("switching between containment and view groups recomputes geometry", () => {
  const containment = viewOf(TWO_GROUPS);

  const grouped: ViewProjection = project(documentOf(TWO_GROUPS), {
    registry,
    direction: "right",
    groups: [{ name: "All", members: ["g.a"] }],
  });

  assert.equal(containment.groups[0]?.kind, "containment");

  assert.equal(grouped.groups[0]?.kind, "view");

  const first = relayout(containment).state;
  const update = relayout(grouped, first);

  assert.equal(update.geometry, "recomputed");

  assert.deepEqual(update.state.layout, layout(grouped));
});

void test("layout groups expose depth for nested containers", () => {
  const result = layoutOf(NESTED);
  const groups: readonly LayoutGroup[] = result.groups;
  const platform = groups.find((group) => group.id === "platform");

  assert.ok(platform);

  assert.equal(platform.depth, 0);

  assert.equal(platform.parentId, undefined);

  const edge = groups.find((group) => group.id === "platform.edge");

  assert.ok(edge);

  assert.equal(edge.parentId, "platform");

  assert.ok(
    groups.findIndex((group) => group.id === "platform") <
      groups.findIndex((group) => group.id === "platform.edge"),
    "parent frames paint before child frames",
  );

  const nodes: readonly LayoutNode[] = result.nodes;

  assert.ok(
    nodes.every((node) => Number.isFinite(node.x) && Number.isFinite(node.y)),
  );
});

void test("nested containers stay contained in every direction", () => {
  for (const direction of ["down", "right", "left", "up"] as const) {
    const result = layoutOf(NESTED, direction);
    const platform = groupOf(result, "platform");
    const edge = groupOf(result, "platform.edge");
    const core = groupOf(result, "platform.core");

    assert.ok(inside(platform, edge));

    assert.ok(inside(platform, core));

    assert.ok(!overlaps(edge, core));

    for (const id of [
      "platform.edge.gateway",
      "platform.core.api",
      "platform.core.db",
    ]) {
      assert.ok(inside(platform, nodeOf(result, id)));
    }
  }
});

void test("a self-loop inside a container keeps the frame and routes a loop", () => {
  const result = layoutOf(SELF_LOOP);
  const group = groupOf(result, "g");
  const node = nodeOf(result, "g.a");

  assert.ok(inside(group, node));

  assert.equal(result.edges.length, 1);

  assert.ok(result.edges[0]!.points.length >= 3);
});

void test("group geometry tokens size the block", () => {
  const base = layout(viewOf(SINGLE_CONTAINER));

  const roomy = layout(viewOf(SINGLE_CONTAINER), {
    groupPadding: 40,
    groupTitleHeight: 40,
  });

  const baseGroup = groupOf(base, "g");
  const roomyGroup = groupOf(roomy, "g");

  assert.equal(roomyGroup.width, baseGroup.width + 32);

  assert.equal(roomyGroup.height, baseGroup.height + 32 + 14);

  assert.equal(nodeOf(roomy, "g.a").x - roomyGroup.x, 40);

  assert.equal(nodeOf(roomy, "g.a").y - roomyGroup.y, 40 + 40);
});

void test("a container can mix direct nodes and child containers", () => {
  const source = [
    'graph "Mixed" {',
    '  outer: group "Outer" {',
    '    a: service "A"',
    '    inner: group "Inner" {',
    '      b: service "B"',
    "    }",
    "    a -> inner.b",
    "  }",
    "}",
    "",
  ].join("\n");

  const result = layoutOf(source);
  const outer = groupOf(result, "outer");
  const inner = groupOf(result, "outer.inner");

  assert.ok(inside(outer, inner));

  assert.ok(inside(outer, nodeOf(result, "outer.a")));

  assert.ok(inside(inner, nodeOf(result, "outer.inner.b")));

  assert.ok(!inside(inner, nodeOf(result, "outer.a")));
});

void test("view groups keep root-scope constraints working", () => {
  const source = [
    'graph "Flat" {',
    '  a: service "A"',
    '  b: service "B"',
    '  c: service "C"',
    "  a -> c",
    "  b -> c",
    "}",
    "",
  ].join("\n");

  const view = project(documentOf(source), {
    registry,
    direction: "right",
    groups: [
      { name: "Clients", members: ["a"] },
      { name: "Services", members: ["b"] },
    ],
    constraints: { align: [["a", "b"]], order: [], pin: [] },
  });

  const result = layout(view);

  assert.ok(view.groups.every((group) => group.kind === "view"));

  assert.equal(nodeOf(result, "a").x, nodeOf(result, "b").x);
});
