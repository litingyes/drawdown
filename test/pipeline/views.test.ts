import test from "node:test";
import assert from "node:assert/strict";
import { compileText } from "@drawdown/compiler";
import { PipelineSession, present } from "@drawdown/pipeline";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";

const registry = createRegistry(builtinVocabularies());
const PATH = "views.draw";

const BASE = [
  'graph "G" {',
  '  view "Services" {',
  "    direction: right",
  "    include: [{ type: service }]",
  "  }",
  '  view "All" {',
  "    direction: down",
  "  }",
  '  a: service "A"',
  '  b: database "B"',
  '  c: service "C"',
  "  a -> b",
  "  c -> b",
  "}",
  "",
].join("\n");

const LAYERS = [
  'graph "Layers" {',
  '  view "Layers" {',
  "    groups: [",
  '      { name: "Clients", members: [mobile, admin] },',
  '      { name: "Services", members: [api, orders] },',
  '      { name: "Storage", members: [db, cache] }',
  "    ]",
  "  }",
  "",
  '  mobile: application "Mobile"',
  '  admin: application "Admin"',
  '  api: service "API"',
  '  orders: service "Orders"',
  '  db: database "DB"',
  '  cache: database "Cache"',
  "",
  "  mobile -> api",
  "  admin -> api",
  "  api -> orders",
  "  orders -> db",
  "  orders -> cache",
  "}",
  "",
].join("\n");

function compiled(source: string) {
  const result = compileText(source, { path: PATH });

  assert.equal(result.state.status, "valid");

  if (result.state.status !== "valid") throw new Error("unreachable");

  return result;
}

function cold(source: string, view?: string) {
  return present(compiled(source), {
    registry,
    ...(view === undefined ? {} : { view }),
  });
}

function assertSameChain(session: PipelineSession, view?: string) {
  const expected = cold(session.text, view);

  assert.equal(expected.status, "rendered");

  if (expected.status !== "rendered") throw new Error("unreachable");

  assert.deepEqual(session.result.view, expected.view);

  assert.deepEqual(session.result.layout, expected.layout);

  assert.deepEqual(session.result.scene, expected.scene);
}

void test("present selects a named view and its direction", () => {
  const result = present(compiled(BASE), { registry, view: "Services" });

  assert.equal(result.status, "rendered");

  if (result.status !== "rendered") throw new Error("unreachable");

  assert.equal(result.view.name, "Services");

  assert.equal(result.view.direction, "right");

  assert.deepEqual(
    result.view.nodes.map((node) => node.id),
    ["a", "c"],
  );

  assert.deepEqual(result.view.edges, []);

  const all = present(compiled(BASE), { registry, view: "All" });

  assert.equal(all.status, "rendered");

  if (all.status !== "rendered") throw new Error("unreachable");

  assert.equal(all.view.name, "All");

  assert.equal(all.view.direction, "down");

  assert.equal(all.view.nodes.length, 3);
});

void test("the first view is used when no selector is given", () => {
  const result = present(compiled(BASE), { registry });

  assert.equal(result.status, "rendered");

  if (result.status !== "rendered") throw new Error("unreachable");

  assert.equal(result.view.name, "Services");

  assert.equal(result.view.direction, "right");

  assert.deepEqual(
    result.view.nodes.map((node) => node.id),
    ["a", "c"],
  );
});

void test("an explicit direction overrides the selected view", () => {
  const result = present(compiled(BASE), {
    registry,
    view: "Services",
    direction: "left",
  });

  assert.equal(result.status, "rendered");

  if (result.status !== "rendered") throw new Error("unreachable");

  assert.equal(result.view.direction, "left");

  assert.equal(result.layout.direction, "left");
});

void test("an unknown view returns unknown-view", () => {
  assert.deepEqual(present(compiled(BASE), { registry, view: "Nope" }), {
    status: "unknown-view",
    selector: "Nope",
  });
});

void test("a session with a selected view equals a cold presentation", () => {
  const session = new PipelineSession(BASE, { path: PATH, view: "Services" });

  assertSameChain(session, "Services");

  const start = BASE.indexOf('"A"');

  session.update({ start, end: start + 3, newText: '"Alpha"' });

  assertSameChain(session, "Services");

  assert.equal(session.result.viewError, undefined);
});

void test("editing the selected view updates its selection", () => {
  const session = new PipelineSession(BASE, { path: PATH, view: "Services" });

  const start = session.text.indexOf("{ type: service }");

  session.update({
    start,
    end: start + "{ type: service }".length,
    newText: "{ type: database }",
  });

  assertSameChain(session, "Services");

  assert.deepEqual(
    session.result.view?.nodes.map((node) => node.id),
    ["b"],
  );
});

void test("a missing view clears the presentation and recovers", () => {
  const session = new PipelineSession(BASE, { path: PATH, view: "Nope" });

  assert.equal(session.result.state.status, "valid");

  assert.equal(session.result.view, undefined);

  assert.equal(session.result.layout, undefined);

  assert.equal(session.result.scene, undefined);

  assert.deepEqual(session.result.viewError, {
    code: "unknown-view",
    selector: "Nope",
  });

  const renamed = BASE.replace('view "All"', 'view "Nope"');

  const found = session.setText(renamed);

  assert.equal(found.stats.mode, "full");

  assert.equal(found.view?.name, "Nope");

  assertSameChain(session, "Nope");

  const removed = session.setText(BASE);

  assert.equal(removed.stats.mode, "no-view");

  assert.equal(removed.view, undefined);

  assert.deepEqual(removed.viewError, {
    code: "unknown-view",
    selector: "Nope",
  });

  const recovered = session.setText(renamed);

  assert.equal(recovered.stats.mode, "full");

  assert.equal(recovered.view?.name, "Nope");
});

void test("view group edits stay equal to a cold presentation", () => {
  const session = new PipelineSession(LAYERS, { path: PATH, view: "Layers" });

  assertSameChain(session, "Layers");

  assert.equal(session.result.layout?.groups.length, 3);

  const start = session.text.indexOf(
    '{ name: "Services", members: [api, orders] }',
  );

  session.update({
    start,
    end: start + '{ name: "Services", members: [api, orders] }'.length,
    newText: '{ name: "Services", members: [api] }',
  });

  assertSameChain(session, "Layers");

  assert.equal(session.result.layout?.groups.length, 3);

  const services = session.result.layout?.groups.find(
    (group) => group.label === "Services",
  );

  assert.deepEqual(services?.id, "~vg:Layers:Services");
});

void test("a selector on a document without views is unknown", () => {
  const source = 'graph "G" {\n  a: service "A"\n}\n';

  assert.deepEqual(present(compiled(source), { registry, view: "Nope" }), {
    status: "unknown-view",
    selector: "Nope",
  });
});

const CONSTRAINED = [
  'graph "Constrained" {',
  '  view "Pinned" {',
  "    direction: right",
  "    pin: [[c, start]]",
  "  }",
  '  view "Plain" {',
  "    direction: right",
  "  }",
  '  a: service "A"',
  '  b: service "B"',
  '  c: service "C"',
  "}",
  "",
].join("\n");

void test("present applies the selected view constraints", () => {
  const pinned = cold(CONSTRAINED, "Pinned");
  const plain = cold(CONSTRAINED, "Plain");

  assert.equal(pinned.status, "rendered");

  assert.equal(plain.status, "rendered");

  if (pinned.status !== "rendered" || plain.status !== "rendered") {
    throw new Error("unreachable");
  }

  assert.deepEqual(pinned.view.constraints, {
    align: [],
    order: [],
    pin: [{ id: "c", side: "start" }],
  });

  assert.equal(plain.view.constraints, undefined);

  const y = (result: typeof pinned, id: string) =>
    result.layout.nodes.find((node) => node.id === id)?.y;

  assert.ok(y(pinned, "c")! < y(pinned, "a")!);

  assert.ok(y(plain, "a")! < y(plain, "c")!);
});

void test("a constraints-only edit relayouts the scene", () => {
  const session = new PipelineSession(CONSTRAINED, {
    path: PATH,
    view: "Pinned",
  });

  assert.deepEqual(session.result.view?.constraints?.pin, [
    { id: "c", side: "start" },
  ]);

  const update = session.setText(
    CONSTRAINED.replace("pin: [[c, start]]", "pin: [[c, end]]"),
  );

  assert.equal(update.stats.mode, "relaid");

  assert.equal(update.stats.layout, "recomputed");

  assert.deepEqual(update.view?.constraints?.pin, [{ id: "c", side: "end" }]);
});

void test("a selected view filters constraints to its visible nodes", () => {
  const source = [
    'graph "Hidden" {',
    '  view "One" {',
    "    include: [{ id: a }]",
    '    align: [["a", "b"]]',
    "  }",
    '  a: service "A"',
    '  b: service "B"',
    "}",
    "",
  ].join("\n");

  const result = cold(source, "One");

  assert.equal(result.status, "rendered");

  if (result.status !== "rendered") throw new Error("unreachable");

  assert.deepEqual(
    result.view.nodes.map((node) => node.id),
    ["a"],
  );

  assert.equal(result.view.constraints, undefined);
});

void test("removing a constraint relayouts and clears the header", () => {
  const session = new PipelineSession(CONSTRAINED, {
    path: PATH,
    view: "Pinned",
  });

  const update = session.setText(
    CONSTRAINED.replace("    pin: [[c, start]]\n", ""),
  );

  assert.equal(update.stats.mode, "relaid");

  assert.equal(update.stats.reusedViewItems, 3);

  assert.equal(update.view?.constraints, undefined);
});
