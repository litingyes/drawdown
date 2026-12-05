import test from "node:test";
import assert from "node:assert/strict";
import { compileText } from "@drawdown/compiler";
import {
  layout,
  relayout,
  type BlockSnapshot,
  type LayoutGroup,
  type LayoutNode,
  type LayoutResult,
  type LayoutState,
  type Rect,
} from "@drawdown/layout";
import { present } from "@drawdown/pipeline";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import { project, type Direction, type ViewConstraints } from "@drawdown/view";

const registry = createRegistry(builtinVocabularies());

const CHECKOUT = [
  'graph "Checkout" {',
  '  customer: person "Customer"',
  '  web: application "Web Store"',
  '  api: service "Orders API"',
  '  pay: service "Payments"',
  '  db: database "Orders DB"',
  '  queue: queue "Events"',
  "  customer -> web",
  "  web -> api",
  "  api -> pay",
  "  api -> db",
  "  api -> queue",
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

function viewOf(
  source: string,
  direction?: Direction,
  constraints?: ViewConstraints,
) {
  const result = compileText(source, { path: "stability.draw" });

  assert.equal(result.state.status, "valid");

  if (result.state.status !== "valid") throw new Error("unreachable");

  return project(result.state.document, {
    registry,
    ...(direction === undefined ? {} : { direction }),
    ...(constraints === undefined ? {} : { constraints }),
  });
}

function nodeOf(result: LayoutResult, id: string) {
  const node = result.nodes.find((candidate) => candidate.id === id);

  assert.ok(node, `missing node ${id}`);

  return node;
}

function rectOf(node: LayoutNode) {
  return {
    x: node.x,
    y: node.y,
    width: node.width,
    height: node.height,
  } satisfies Rect;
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

function sameRect(first: Rect, second: Rect) {
  return (
    first.x === second.x &&
    first.y === second.y &&
    first.width === second.width &&
    first.height === second.height
  );
}

function assertRectsEqual(
  actual: LayoutResult,
  expected: LayoutResult,
  ids: readonly string[],
) {
  for (const id of ids) {
    assert.ok(
      sameRect(rectOf(nodeOf(actual, id)), rectOf(nodeOf(expected, id))),
      `${id} moved`,
    );
  }
}

function firstState(source: string, stability: "cold" | "stable" = "cold") {
  return relayout(viewOf(source), undefined, { stability }).state;
}

function stableState(
  source: string,
  previous: LayoutState,
  options: { direction?: Direction; constraints?: ViewConstraints } = {},
) {
  return relayout(
    viewOf(source, options.direction, options.constraints),
    previous,
    { stability: "stable" },
  );
}

void test("a cold relayout still equals the layout entry point", () => {
  const update = relayout(viewOf(CHECKOUT), undefined);

  assert.equal(update.geometry, "recomputed");

  assert.equal(update.state.stability, "cold");

  assert.ok(update.state.snapshot);

  assert.equal(update.movement, undefined);

  assert.deepEqual(update.state.layout, layout(viewOf(CHECKOUT)));
});

void test("the cold path ignores the stability option", () => {
  const update = relayout(viewOf(CHECKOUT), undefined, {
    stability: "stable",
  });

  assert.deepEqual(update.state.layout, layout(viewOf(CHECKOUT)));

  assert.equal(update.movement, undefined);
});

void test("a stable relayout without a previous state equals the cold layout", () => {
  const update = relayout(viewOf(CHECKOUT), undefined, {
    stability: "stable",
  });

  assert.equal(update.state.stability, "stable");

  assert.equal(update.geometry, "recomputed");

  assert.deepEqual(update.state.layout, layout(viewOf(CHECKOUT)));
});

void test("an unchanged view in stable mode equals the cold layout", () => {
  const cold = firstState(CHECKOUT);
  const update = stableState(CHECKOUT, cold);

  assert.equal(update.geometry, "recomputed");

  assert.deepEqual(update.state.layout, layout(viewOf(CHECKOUT)));
});

void test("a survivor keeps its previous layer when an edge is removed", () => {
  const base = firstState(CHECKOUT);

  const update = stableState(CHECKOUT.replace("  web -> api\n", ""), base);

  assert.equal(update.geometry, "recomputed");

  assertRectsEqual(update.state.layout, base.layout, [
    "customer",
    "web",
    "api",
    "pay",
    "db",
    "queue",
  ]);

  assert.equal(update.movement?.moved, 0);

  const snapshot = update.state.snapshot;

  assert.ok(snapshot);

  for (const [id, block] of base.snapshot?.blocks ?? []) {
    assert.deepEqual(
      snapshot.blocks.get(id),
      block,
      `${id} changed its layer or order`,
    );
  }
});

void test("adding a node to the last layer moves no surviving node", () => {
  const base = firstState(CHECKOUT);

  const source = CHECKOUT.replace(
    "  api -> queue",
    '  api -> cache\n  cache: database "Cache"\n  api -> queue',
  );

  const cold = relayout(viewOf(source), base);
  const stable = stableState(source, base);

  assertRectsEqual(stable.state.layout, base.layout, [
    "customer",
    "web",
    "api",
    "pay",
    "db",
    "queue",
  ]);

  assert.ok(
    (cold.movement?.moved ?? 0) > (stable.movement?.moved ?? 0),
    "the cold layout should move more nodes than the stable layout",
  );

  assert.deepEqual(stable.movement, {
    added: 1,
    kept: 6,
    moved: 0,
    movedIds: [],
    removed: 0,
  });

  assert.equal(nodeOf(stable.state.layout, "cache").y, 544);
});

void test("a survivor never moves to an earlier layer", () => {
  const base = firstState(CHECKOUT);

  const update = stableState(CHECKOUT.replace("  web -> api\n", ""), base);
  const snapshot = update.state.snapshot;

  assert.ok(snapshot);

  for (const [id, block] of base.snapshot?.blocks ?? []) {
    const current: BlockSnapshot | undefined = snapshot.blocks.get(id);

    assert.ok(current, `missing ${id}`);

    assert.ok(current.layer >= block.layer, `${id} moved to an earlier layer`);
  }

  assert.ok(
    (nodeOf(update.state.layout, "api").y ?? 0) >
      (nodeOf(update.state.layout, "customer").y ?? 0),
  );
});

void test("a new node is merged after its declaration-order neighbour", () => {
  const source = [
    'graph "Order" {',
    '  a: service "A"',
    '  b: service "B"',
    '  c: service "C"',
    "  a -> b",
    "  a -> c",
    "}",
    "",
  ].join("\n");

  const base = firstState(source);

  const edited = source.replace(
    "  a -> c",
    '  x: service "X"\n  a -> c\n  a -> x',
  );

  const stable = stableState(edited, base);

  const snapshot = stable.state.snapshot;

  assert.ok(snapshot);

  const c = snapshot.blocks.get("c");
  const x = snapshot.blocks.get("x");

  assert.ok(c);

  assert.ok(x);

  assert.equal(x.layer, c.layer);

  assert.ok(x.index > c.index, "x should follow its declared neighbour");
});

void test("a new scope is laid out from scratch", () => {
  const source = [
    'graph "Grow" {',
    '  a: service "A"',
    '  b: service "B"',
    "  a -> b",
    "}",
    "",
  ].join("\n");

  const base = firstState(source);

  const edited = source.replace(
    '  b: service "B"',
    '  g: group "Grouped" {\n    x: service "X"\n    y: service "Y"\n    x -> y\n  }\n  b: service "B"\n  g.x -> b',
  );

  const plain = layout(viewOf(edited));
  const stable = stableState(edited, base);

  assertRectsEqual(stable.state.layout, plain, ["a"]);

  const snapshot = stable.state.snapshot;

  assert.ok(snapshot);

  assert.equal(snapshot.blocks.get("g.x")?.index, 0);

  assert.equal(snapshot.blocks.get("g.y")?.index, 0);

  assert.equal(snapshot.blocks.get("g.x")?.layer, 0);

  assert.equal(snapshot.blocks.get("g.y")?.layer, 1);
});

void test("unchanged layers keep their cross offset when another layer grows", () => {
  const base = firstState(CHECKOUT);

  const source = CHECKOUT.replace(
    "  api -> queue",
    '  api -> audit\n  audit: service "Audit log with a very long label"\n  api -> queue',
  );

  const cold = relayout(viewOf(source), base);
  const stable = stableState(source, base);

  assertRectsEqual(stable.state.layout, base.layout, [
    "customer",
    "web",
    "api",
    "pay",
    "db",
    "queue",
  ]);

  assert.ok(
    !sameRect(
      rectOf(nodeOf(cold.state.layout, "customer")),
      rectOf(nodeOf(base.layout, "customer")),
    ),
    "the cold layout should recenter the surviving layers",
  );

  assert.equal(nodeOf(stable.state.layout, "audit").y, 544);
});

void test("a direction change falls back to the cold layout", () => {
  const base = firstState(CHECKOUT);

  const update = stableState(CHECKOUT, base, { direction: "right" });

  assert.equal(update.geometry, "recomputed");

  assert.deepEqual(
    update.state.layout,
    layout(viewOf(CHECKOUT), { direction: "right" }),
  );
});

void test("order and pin still win over the stable order", () => {
  const source = [
    'graph "Intake" {',
    '  ingest: service "Ingest"',
    '  validate: service "Validate"',
    '  enrich: service "Enrich"',
    '  audit: service "Audit"',
    "  ingest -> validate",
    "  ingest -> enrich",
    "  ingest -> audit",
    "}",
    "",
  ].join("\n");

  const constraints: ViewConstraints = {
    align: [],
    order: [["audit", "validate"]],
    pin: [{ id: "enrich", side: "end" }],
  };

  const base = relayout(viewOf(source), undefined, {}).state;

  const edited = source.replace(
    "  ingest -> audit",
    '  ingest -> metrics\n  metrics: service "Metrics"\n  ingest -> audit',
  );

  const stable = stableState(edited, base, { constraints });

  const layoutOfEdit = stable.state.layout;
  const audit = nodeOf(layoutOfEdit, "audit");
  const validate = nodeOf(layoutOfEdit, "validate");
  const enrich = nodeOf(layoutOfEdit, "enrich");
  const metrics = nodeOf(layoutOfEdit, "metrics");

  assert.ok(audit.x < validate.x, "order should put audit before validate");

  const layer = layoutOfEdit.nodes.filter((node) => node.y === enrich.y);

  assert.equal(layer.length, 4);

  for (const node of layer) {
    assert.ok(node.x <= enrich.x, "pin should keep enrich at the end");
  }

  assert.ok(metrics.x >= 0);
});

void test("an align scope keeps its cold layering", () => {
  const source = [
    'graph "Observability" {',
    '  view "Side by side" {',
    "    direction: right",
    '    align: [["gateway", "metrics"]]',
    "  }",
    '  client: application "Client"',
    '  gateway: service "Gateway"',
    '  metrics: service "Metrics"',
    '  store: database "Store"',
    "  client -> gateway",
    "  gateway -> store",
    "  metrics -> store",
    "}",
    "",
  ].join("\n");

  const constraints: ViewConstraints = {
    align: [["gateway", "metrics"]],
    order: [],
    pin: [],
  };

  const compiled = compileText(source, { path: "align.draw" });

  assert.equal(compiled.state.status, "valid");

  if (compiled.state.status !== "valid") throw new Error("unreachable");

  const base = relayout(
    project(compiled.state.document, {
      registry,
      direction: "right",
      constraints,
    }),
    undefined,
    { stability: "stable" },
  ).state;

  const edited = source.replace(
    '  metrics: service "Metrics"',
    '  metrics: service "Metrics"\n  probe: service "Probe"',
  );

  const stable = stableState(edited, base, {
    direction: "right",
    constraints,
  });

  assert.equal(
    nodeOf(stable.state.layout, "gateway").x,
    nodeOf(stable.state.layout, "metrics").x,
  );

  assert.ok((stable.state.snapshot?.blocks.get("probe")?.layer ?? 0) >= 0);
});

void test("stable layering keeps compound containment valid", () => {
  const base = firstState(NESTED);

  const edited = NESTED.replace(
    '      db: database "Primary DB"',
    '      db: database "Primary DB"\n      cache: database "Cache"',
  );

  const update = stableState(edited, base);

  assertRectsEqual(update.state.layout, base.layout, [
    "client",
    "platform.edge.gateway",
    "platform.core.api",
  ]);

  const platform = update.state.layout.groups.find(
    (group) => group.id === "platform",
  );

  const core = update.state.layout.groups.find(
    (group) => group.id === "platform.core",
  );

  assert.ok(platform);

  assert.ok(core);

  assert.ok(inside(platform, core));

  const children = update.state.layout.nodes.filter((node) =>
    node.id.startsWith("platform.core."),
  );

  assert.equal(children.length, 3);

  for (const node of children) assert.ok(inside(core, rectOf(node)));

  const siblings = update.state.layout.nodes.filter(
    (node) =>
      node.id.startsWith("platform.core.") && node.id !== "platform.core.db",
  );

  for (let first = 0; first < siblings.length; first += 1) {
    for (let second = first + 1; second < siblings.length; second += 1) {
      assert.ok(
        !overlaps(rectOf(siblings[first]!), rectOf(siblings[second]!)),
        "siblings overlap",
      );
    }
  }
});

void test("stable repositioning is deterministic", () => {
  const base = firstState(CHECKOUT);

  const source = CHECKOUT.replace(
    "  api -> queue",
    '  api -> cache\n  cache: database "Cache"\n  api -> queue',
  );

  const first = stableState(source, base);
  const second = stableState(source, base);

  assert.deepEqual(first.state.layout, second.state.layout);

  assert.deepEqual(first.state.snapshot, second.state.snapshot);

  assert.deepEqual(first.movement, second.movement);
});

void test("switching from stable to cold recomputes the cold layout", () => {
  const base = firstState(CHECKOUT, "stable");

  const update = relayout(viewOf(CHECKOUT), base);

  assert.equal(update.geometry, "recomputed");

  assert.deepEqual(update.state.layout, layout(viewOf(CHECKOUT)));

  assert.equal(update.state.stability, "cold");
});

void test("a property edit reuses the stable geometry", () => {
  const source = CHECKOUT.replace(
    '  api: service "Orders API"',
    '  api: service "Orders API" { timeout: 30 }',
  );

  const base = firstState(CHECKOUT, "stable");
  const update = relayout(viewOf(source), base, { stability: "stable" });

  assert.equal(update.geometry, "reused");

  assert.equal(update.movement?.moved, 0);

  assert.equal(update.movement?.kept, 6);

  assert.deepEqual(update.state.layout, base.layout);

  assert.deepEqual(update.state.snapshot, base.snapshot);
});

function presentedView(source: string) {
  const compiled = compileText(source, { path: "stability.draw" });

  assert.equal(compiled.state.status, "valid");

  const presented = present(compiled, { registry, direction: "right" });

  assert.equal(presented.status, "rendered");

  if (presented.status !== "rendered") throw new Error("unreachable");

  return presented.view;
}

const FUZZ = [
  'graph "Fuzz" {',
  '  a: service "A"',
  '  b: service "B"',
  '  c: service "C"',
  '  d: service "D"',
  "  a -> b",
  "  a -> c",
  "  b -> d",
  "}",
  "",
].join("\n");

const FUZZ_EDITS: readonly {
  readonly find: string;
  readonly replace: string;
}[] = [
  { find: '  c: service "C"', replace: '  c: service "C with a longer label"' },
  {
    find: "  a -> c",
    replace: '  a -> c\n  a -> e\n  e: service "E"',
  },
  { find: "  b -> d\n", replace: "" },
  {
    find: '  d: service "D"',
    replace:
      '  g: group "G" {\n    x: service "X"\n    y: service "Y"\n    x -> y\n  }\n  d: service "D"\n  g.x -> d',
  },
  {
    find: "  a -> c",
    replace: '  a -> c\n  a -> wide\n  wide: service "A wide label"',
  },
];

void test("a deterministic edit sequence keeps the stable layout valid", () => {
  let text = FUZZ;

  let previous = relayout(viewOf(text), undefined, {
    stability: "stable",
  }).state;

  for (const edit of FUZZ_EDITS) {
    const start = text.indexOf(edit.find);

    assert.ok(start >= 0, `missing ${edit.find}`);

    text = `${text.slice(0, start)}${edit.replace}${text.slice(start + edit.find.length)}`;

    const view = viewOf(text);
    const before = previous;
    const update = relayout(view, before, { stability: "stable" });

    previous = update.state;

    assert.equal(update.geometry, "recomputed");

    const snapshot = update.state.snapshot;

    assert.ok(snapshot);

    for (const [id, block] of before.snapshot?.blocks ?? []) {
      const after = snapshot.blocks.get(id);

      if (after === undefined) continue;

      assert.ok(after.layer >= block.layer, `${id} moved to an earlier layer`);
    }

    const nodes = update.state.layout.nodes;

    for (let first = 0; first < nodes.length; first += 1) {
      for (let second = first + 1; second < nodes.length; second += 1) {
        const left = snapshot.blocks.get(nodes[first]!.id);
        const right = snapshot.blocks.get(nodes[second]!.id);

        if (left?.scope !== right?.scope) continue;

        assert.ok(
          !overlaps(rectOf(nodes[first]!), rectOf(nodes[second]!)),
          `${nodes[first]!.id} overlaps ${nodes[second]!.id}`,
        );
      }
    }

    for (const node of nodes) {
      const scope = snapshot.blocks.get(node.id)?.scope;

      if (scope === undefined || scope === null) continue;

      const frame: LayoutGroup | undefined = update.state.layout.groups.find(
        (group) => group.id === scope,
      );

      assert.ok(frame, `missing frame ${scope}`);

      assert.ok(inside(frame, rectOf(node)));
    }

    for (const edge of view.edges) {
      if (!edge.directed && !edge.bidirectional) continue;

      if (edge.source === edge.target) continue;

      const source = snapshot.blocks.get(edge.source);
      const target = snapshot.blocks.get(edge.target);

      if (source === undefined || target === undefined) continue;

      if (source.scope !== target.scope) continue;

      assert.ok(
        source.layer < target.layer,
        `${edge.source} -> ${edge.target} broke layering`,
      );
    }

    const again = relayout(view, before, { stability: "stable" });

    assert.deepEqual(again.state.layout, update.state.layout);
  }
});

void test("an empty document keeps the cold empty canvas in stable mode", () => {
  const empty = ["graph {}", ""].join("\n");

  const first = relayout(viewOf(empty), undefined, {
    stability: "stable",
  }).state;

  const update = relayout(viewOf(empty), first, { stability: "stable" });

  assert.equal(update.geometry, "reused");

  assert.deepEqual(update.state.layout, layout(viewOf(empty)));

  assert.equal(update.state.layout.width, 80);

  assert.equal(update.state.layout.height, 80);
});

void test("view groups stay visual overlays in stable mode", () => {
  const source = [
    'graph "Layers" {',
    '  view "Layers" {',
    "    direction: right",
    "    groups: [",
    '      { name: "Clients", members: [mobile, admin] },',
    '      { name: "Services", members: [api, orders] }',
    "    ]",
    "  }",
    '  mobile: application "Mobile"',
    '  admin: application "Admin"',
    '  api: service "API Gateway"',
    '  orders: service "Orders"',
    "  mobile -> api",
    "  admin -> api",
    "  api -> orders",
    "}",
    "",
  ].join("\n");

  const base = relayout(presentedView(source), undefined, {
    stability: "stable",
  }).state;

  const edited = source.replace(
    '  orders: service "Orders"',
    '  orders: service "Orders"\n  cache: database "Cache"\n  api -> cache',
  );

  const update = relayout(presentedView(edited), base, {
    stability: "stable",
  });

  assertRectsEqual(update.state.layout, base.layout, [
    "mobile",
    "admin",
    "api",
    "orders",
  ]);

  const clients = update.state.layout.groups.find((group) =>
    group.id.startsWith("~vg:"),
  );

  assert.ok(clients);

  for (const group of update.state.layout.groups) {
    assert.equal(group.depth, 0);
  }
});

void test("a previous state without a snapshot falls back to the cold layout", () => {
  const base = firstState(CHECKOUT);

  const bare = {
    view: base.view,
    layout: base.layout,
    intent: base.intent,
  } satisfies LayoutState;

  const edited = CHECKOUT.replace("  web -> api\n", "");

  const update = relayout(viewOf(edited), bare, { stability: "stable" });

  assert.equal(update.geometry, "recomputed");

  assert.deepEqual(update.state.layout, layout(viewOf(edited)));

  assert.ok(update.state.snapshot);
});
