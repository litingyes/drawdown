import test from "node:test";
import assert from "node:assert/strict";
import { compileText } from "@drawdown/compiler";
import { layout } from "@drawdown/layout";
import { PipelineSession, present } from "@drawdown/pipeline";
import { buildScene } from "@drawdown/renderer";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import { defaultTheme } from "@drawdown/theme";
import {
  isDirection,
  project,
  type Direction,
  type ViewProjection,
} from "@drawdown/view";

const registry = createRegistry(builtinVocabularies());
const PATH = "stability.draw";

const SOURCE = [
  'graph "Checkout" {',
  '  view "Wide" {',
  "  }",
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

function compiled(text: string) {
  const result = compileText(text, { path: PATH });

  assert.equal(result.state.status, "valid");

  if (result.state.status !== "valid") throw new Error("unreachable");

  return result;
}

function directionOf(result: ReturnType<typeof compileText>) {
  const value = result.views[0]?.options["direction"];

  return isDirection(value) ? value : "down";
}

function projectionOf(text: string, direction?: Direction) {
  const result = compileText(text, { path: PATH });

  assert.equal(result.state.status, "valid");

  if (result.state.status !== "valid") throw new Error("unreachable");

  const selected = result.views[0];

  return project(result.state.document, {
    registry,
    id: selected?.id ?? "view-1",
    name: selected?.name ?? "View",
    direction: direction ?? directionOf(result),
  }) satisfies ViewProjection;
}

function coldLayout(text: string, direction?: Direction) {
  return layout(projectionOf(text, direction));
}

function sceneOf(text: string) {
  const result = compiled(text);

  return buildScene(
    layout(projectionOf(text)),
    defaultTheme,
    result.ast.graph?.name === undefined
      ? {}
      : { title: result.ast.graph.name },
  );
}

function update(session: PipelineSession, find: string, replacement: string) {
  const start = session.text.indexOf(find);

  assert.ok(start >= 0, `expected to find ${find}`);

  return session.update({
    start,
    end: start + find.length,
    newText: replacement,
  });
}

function rectsOf(session: PipelineSession) {
  const result = new Map<string, string>();

  for (const node of session.result.layout?.nodes ?? []) {
    result.set(node.id, `${node.x}/${node.y}/${node.width}/${node.height}`);
  }

  return result;
}

function sceneObject(session: PipelineSession, id: string) {
  const object = session.result.scene?.objects.find(
    (candidate) => candidate.id === id,
  );

  assert.ok(object, `missing scene object ${id}`);

  return object;
}

function presentedLayout(text: string) {
  const presented = present(compiled(text), { registry });

  assert.equal(presented.status, "rendered");

  if (presented.status !== "rendered") throw new Error("unreachable");

  return presented.layout;
}

void test("a stable session starts from the cold chain", () => {
  const session = new PipelineSession(SOURCE, {
    path: PATH,
    stability: "stable",
  });

  assert.deepEqual(session.result.view, projectionOf(SOURCE));

  assert.deepEqual(session.result.layout, coldLayout(SOURCE));

  assert.deepEqual(session.result.scene, sceneOf(SOURCE));
});

void test("an added node moves no surviving node", () => {
  const session = new PipelineSession(SOURCE, {
    path: PATH,
    stability: "stable",
  });

  const before = rectsOf(session);

  const result = update(
    session,
    "  api -> queue",
    '  api -> cache\n  cache: database "Cache"\n  api -> queue',
  );

  assert.equal(result.stats.mode, "relaid");

  assert.equal(result.stats.layout, "recomputed");

  assert.equal(result.stats.movedLayoutObjects, 0);

  assert.equal(result.stats.keptLayoutObjects, 6);

  assert.deepEqual(result.movement, {
    added: 1,
    kept: 6,
    moved: 0,
    movedIds: [],
    removed: 0,
  });

  const after = rectsOf(session);

  for (const [id, rect] of before) assert.equal(after.get(id), rect, id);

  assert.ok(after.has("cache"));

  assert.deepEqual(
    session.result.scene,
    buildScene(session.result.layout!, defaultTheme, { title: "Checkout" }),
  );

  assert.deepEqual(session.result.view, projectionOf(session.text));
});

void test("stable scene patches reuse unmoved node objects", () => {
  const stable = new PipelineSession(SOURCE, {
    path: PATH,
    stability: "stable",
  });

  const stableBefore = sceneObject(stable, "node:customer");

  const stableUpdate = update(
    stable,
    "  api -> queue",
    '  api -> cache\n  cache: database "Cache"\n  api -> queue',
  );

  assert.equal(sceneObject(stable, "node:customer"), stableBefore);

  assert.ok(
    !(stableUpdate.scenePatch?.updated ?? []).includes("node:customer"),
  );

  const cold = new PipelineSession(SOURCE, { path: PATH });

  const coldBefore = sceneObject(cold, "node:customer");

  update(
    cold,
    "  api -> queue",
    '  api -> cache\n  cache: database "Cache"\n  api -> queue',
  );

  assert.notEqual(sceneObject(cold, "node:customer"), coldBefore);
});

void test("a property edit reuses the stable geometry", () => {
  const session = new PipelineSession(SOURCE, {
    path: PATH,
    stability: "stable",
  });

  const result = update(
    session,
    '  api: service "Orders API"',
    '  api: service "Orders API" { timeout: 30 }',
  );

  assert.equal(result.stats.mode, "cached");

  assert.equal(result.stats.layout, "reused");

  assert.equal(result.stats.movedLayoutObjects, 0);

  assert.equal(result.stats.keptLayoutObjects, 6);

  assert.equal(result.movement?.moved, 0);

  assert.equal(result.movement?.movedIds.length, 0);
});

void test("an invalid document clears the stable state and recovers cold", () => {
  const session = new PipelineSession(SOURCE, {
    path: PATH,
    stability: "stable",
  });

  const broken = update(session, "  customer -> web", "  customer -> :");

  assert.equal(broken.stats.mode, "invalid");

  assert.equal(broken.layout, undefined);

  assert.equal(broken.scene, undefined);

  assert.equal(broken.stats.movedLayoutObjects, 0);

  const recovered = update(session, "  customer -> :", "  customer -> web");

  assert.equal(recovered.stats.mode, "full");

  assert.equal(recovered.stats.layout, "recomputed");

  assert.deepEqual(session.result.layout, coldLayout(session.text));

  assert.equal(recovered.stats.movedLayoutObjects, 0);
});

void test("a direction change falls back to the cold layout", () => {
  const session = new PipelineSession(SOURCE, {
    path: PATH,
    stability: "stable",
  });

  const result = update(
    session,
    'view "Wide" {\n  }',
    'view "Wide" {\n    direction: right\n  }',
  );

  assert.equal(result.stats.mode, "relaid");

  assert.equal(result.stats.layout, "recomputed");

  assert.equal(session.result.view?.direction, "right");

  assert.deepEqual(session.result.layout, coldLayout(session.text, "right"));
});

void test("a theme geometry change relaid stably without stale state", () => {
  const themed = [
    'graph "Checkout" {',
    '  theme "Roomy" {',
    "    geometry: { nodeGap: 80 }",
    "  }",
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

  const session = new PipelineSession(themed, {
    path: PATH,
    stability: "stable",
  });

  const initial = session.result.layout;

  assert.ok(initial);

  assert.equal(initial.nodes.length, 6);

  assert.deepEqual(initial, presentedLayout(themed));

  const result = update(session, "nodeGap: 80", "nodeGap: 120");

  assert.equal(result.stats.mode, "relaid");

  assert.equal(result.stats.layout, "recomputed");

  assert.ok(result.stats.movedLayoutObjects > 0);

  const current = session.result.layout;

  assert.ok(current);

  const pay = current.nodes.find((node) => node.id === "pay");
  const db = current.nodes.find((node) => node.id === "db");

  assert.ok(pay);

  assert.ok(db);

  assert.equal(db.x - pay.x - pay.width, 120);

  const payBefore = initial.nodes.find((node) => node.id === "pay");
  const dbBefore = initial.nodes.find((node) => node.id === "db");

  assert.ok(payBefore);

  assert.ok(dbBefore);

  assert.equal(dbBefore.x - payBefore.x - payBefore.width, 80);

  const queue = current.nodes.find((node) => node.id === "queue");

  assert.ok(queue);

  assert.ok(payBefore.x < dbBefore.x);

  assert.ok(pay.x < db.x && db.x < queue.x, "the layer order should survive");
});
