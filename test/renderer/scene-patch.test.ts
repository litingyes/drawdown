import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compileText } from "@drawdown/compiler";
import {
  layout,
  type LayoutEdge,
  type LayoutNode,
  type LayoutResult,
} from "@drawdown/layout";
import { buildScene, patchScene, type SceneGraph } from "@drawdown/renderer";
import { defaultTheme, type Theme } from "@drawdown/theme";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import { project } from "@drawdown/view";

const registry = createRegistry(builtinVocabularies());
const PATH = "scene-patch.draw";
const TITLE = "G";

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

function readExample(relative: string) {
  return readFileSync(
    new URL(`../../examples/${relative}`, import.meta.url),
    "utf8",
  );
}

function layoutOf(source: string) {
  const result = compileText(source, { path: PATH });

  assert.equal(result.state.status, "valid");

  if (result.state.status !== "valid") throw new Error("unreachable");

  return layout(project(result.state.document, { registry }));
}

function sceneOf(source: string, theme: Theme = defaultTheme, title = TITLE) {
  return buildScene(layoutOf(source), theme, { title });
}

function patchOf(
  source: string,
  previous: SceneGraph,
  theme: Theme = defaultTheme,
  title = TITLE,
) {
  return patchScene(layoutOf(source), theme, { previous, title });
}

function idsOf(scene: SceneGraph) {
  return scene.objects.map((object) => object.id);
}

function objectById(scene: SceneGraph, id: string) {
  const object = scene.objects.find((candidate) => candidate.id === id);

  assert.ok(object, `expected scene object ${id}`);

  return object;
}

void test("the first patch rebuilds every scene object", () => {
  const layoutResult = layoutOf(BASE);
  const expected = buildScene(layoutResult, defaultTheme, { title: TITLE });
  const update = patchScene(layoutResult, defaultTheme, { title: TITLE });

  assert.deepEqual(update.scene, expected);

  assert.equal(update.patch.mode, "rebuilt");

  assert.equal(update.patch.header, "updated");

  assert.equal(update.patch.reused, 0);

  assert.equal(update.patch.reordered, false);

  assert.deepEqual(update.patch.added, idsOf(expected));

  assert.deepEqual(update.patch.updated, []);

  assert.deepEqual(update.patch.removed, []);

  assert.deepEqual(update.patch.order, idsOf(expected));
});

void test("an unchanged scene reuses every object by identity", () => {
  const first = sceneOf(BASE);
  const update = patchOf(BASE, first);

  assert.deepEqual(update.scene, first);

  assert.equal(update.patch.mode, "reused");

  assert.equal(update.patch.header, "reused");

  assert.equal(update.patch.reused, first.objects.length);

  assert.deepEqual(update.patch.added, []);

  assert.deepEqual(update.patch.updated, []);

  assert.deepEqual(update.patch.removed, []);

  assert.deepEqual(update.patch.order, idsOf(first));

  for (const [index, object] of update.scene.objects.entries()) {
    assert.equal(object, first.objects[index]);
  }
});

void test("a trait edit updates only the styled node", () => {
  const first = sceneOf(BASE);

  const update = patchOf(
    BASE.replace('service "A"', 'service "A" with critical'),
    first,
  );

  assert.deepEqual(
    update.scene,
    sceneOf(BASE.replace('service "A"', 'service "A" with critical')),
  );

  assert.equal(update.patch.mode, "patched");

  assert.equal(update.patch.header, "reused");

  assert.deepEqual(update.patch.updated, ["node:a"]);

  assert.equal(update.patch.reused, first.objects.length - 1);

  assert.equal(
    objectById(update.scene, "label:a"),
    objectById(first, "label:a"),
  );

  assert.notEqual(
    objectById(update.scene, "node:a"),
    objectById(first, "node:a"),
  );
});

void test("a label edit updates the shape and its text", () => {
  const first = sceneOf(BASE);
  const update = patchOf(BASE.replace('"A"', '"Alpha"'), first);

  assert.deepEqual(update.scene, sceneOf(BASE.replace('"A"', '"Alpha"')));

  assert.equal(update.patch.mode, "patched");

  assert.deepEqual(update.patch.updated, ["node:a", "label:a"]);

  assert.equal(
    objectById(update.scene, "label:b"),
    objectById(first, "label:b"),
  );

  assert.equal(objectById(update.scene, "node:b"), objectById(first, "node:b"));
});

void test("a type edit updates a shape with a different kind", () => {
  const first = sceneOf(BASE);
  const update = patchOf(BASE.replace('database "B"', 'person "B"'), first);

  assert.deepEqual(
    update.scene,
    sceneOf(BASE.replace('database "B"', 'person "B"')),
  );

  assert.equal(update.patch.mode, "patched");

  assert.deepEqual(update.patch.updated, ["node:b"]);

  assert.equal(objectById(update.scene, "node:b").kind, "ellipse");

  assert.equal(
    objectById(update.scene, "label:b"),
    objectById(first, "label:b"),
  );
});

void test("an edge label edit updates the path and its label", () => {
  const first = sceneOf(BASE);
  const update = patchOf(BASE.replace('"read"', '"reads"'), first);

  assert.deepEqual(update.scene, sceneOf(BASE.replace('"read"', '"reads"')));

  const edge = first.objects.find((object) => object.kind === "path");

  assert.ok(edge);

  const edgeLabel = first.objects.find(
    (object) => object.kind === "text" && object.background !== undefined,
  );

  assert.ok(edgeLabel);

  assert.equal(update.patch.mode, "patched");

  assert.deepEqual(update.patch.updated, [edge.id, edgeLabel.id]);

  assert.equal(
    objectById(update.scene, "label:a"),
    objectById(first, "label:a"),
  );
});

void test("a group label edit updates the frame and its title", () => {
  const first = sceneOf(BASE);

  const update = patchOf(
    BASE.replace('group "Group"', 'group "Backend"'),
    first,
  );

  assert.deepEqual(
    update.scene,
    sceneOf(BASE.replace('group "Group"', 'group "Backend"')),
  );

  assert.equal(update.patch.mode, "patched");

  assert.deepEqual(update.patch.updated, ["group:g", "group-label:g"]);

  assert.equal(objectById(update.scene, "group-label:g").text, "Backend");
});

void test("a title-only change updates the header and reuses objects", () => {
  const first = sceneOf(BASE);

  const update = patchScene(layoutOf(BASE), defaultTheme, {
    previous: first,
    title: "Renamed",
  });

  assert.deepEqual(
    update.scene,
    buildScene(layoutOf(BASE), defaultTheme, { title: "Renamed" }),
  );

  assert.equal(update.patch.mode, "patched");

  assert.equal(update.patch.header, "updated");

  assert.equal(update.patch.reused, first.objects.length);

  assert.deepEqual(update.patch.added, []);

  assert.deepEqual(update.patch.updated, []);

  assert.deepEqual(update.patch.removed, []);

  assert.equal(update.scene.title, "Renamed");
});

void test("a header-only size change reuses every object", () => {
  const layoutResult = layoutOf(BASE);
  const first = buildScene(layoutResult, defaultTheme, { title: TITLE });
  const wider = { ...layoutResult, width: layoutResult.width + 10 };

  const update = patchScene(wider, defaultTheme, {
    previous: first,
    title: TITLE,
  });

  assert.equal(update.patch.mode, "patched");

  assert.equal(update.patch.header, "updated");

  assert.equal(update.patch.reused, first.objects.length);

  assert.deepEqual(update.patch.updated, []);

  assert.equal(update.scene.width, wider.width);
});

function node(overrides: Partial<LayoutNode> = {}) {
  return {
    id: "x",
    label: "X",
    type: "graph:service",
    traits: [],
    order: 2,
    x: 700,
    y: 40,
    width: 120,
    height: 48,
    ...overrides,
  } satisfies LayoutNode;
}

function withAddedItem(
  layoutResult: LayoutResult,
  item: LayoutNode,
  edge?: LayoutEdge,
) {
  return {
    ...layoutResult,
    width: layoutResult.width + 160,
    nodes: [...layoutResult.nodes, item],
    ...(edge === undefined ? {} : { edges: [...layoutResult.edges, edge] }),
  } satisfies LayoutResult;
}

void test("an added item reports exactly the new objects", () => {
  const layoutResult = layoutOf(BASE);
  const first = buildScene(layoutResult, defaultTheme, { title: TITLE });
  const added = node();
  const next = withAddedItem(layoutResult, added);

  const update = patchScene(next, defaultTheme, {
    previous: first,
    title: TITLE,
  });

  assert.deepEqual(
    update.scene,
    buildScene(next, defaultTheme, { title: TITLE }),
  );

  assert.equal(update.patch.mode, "patched");

  assert.equal(update.patch.header, "updated");

  assert.deepEqual(update.patch.added, ["node:x", "label:x"]);

  assert.deepEqual(update.patch.updated, []);

  assert.deepEqual(update.patch.removed, []);

  assert.equal(update.patch.reused, first.objects.length);

  assert.equal(update.patch.reordered, false);
});

void test("a removed item is reported in the previous order", () => {
  const layoutResult = layoutOf(BASE);
  const first = buildScene(layoutResult, defaultTheme, { title: TITLE });

  const next: LayoutResult = {
    ...layoutResult,
    nodes: layoutResult.nodes.filter((item) => item.id !== "b"),
    edges: [],
  };

  const update = patchScene(next, defaultTheme, {
    previous: first,
    title: TITLE,
  });

  assert.deepEqual(
    update.scene,
    buildScene(next, defaultTheme, { title: TITLE }),
  );

  const nextIds = new Set(idsOf(update.scene));
  const removed = idsOf(first).filter((id) => !nextIds.has(id));

  assert.equal(update.patch.mode, "patched");

  assert.deepEqual(update.patch.removed, removed);

  assert.deepEqual(update.patch.added, []);

  assert.deepEqual(update.patch.updated, []);

  assert.equal(update.patch.reused, first.objects.length - removed.length);
});

void test("a pure reorder reuses every object and marks the order", () => {
  const layoutResult = layoutOf(BASE);
  const first = buildScene(layoutResult, defaultTheme, { title: TITLE });

  const next = {
    ...layoutResult,
    nodes: layoutResult.nodes.toReversed(),
  };

  const update = patchScene(next, defaultTheme, {
    previous: first,
    title: TITLE,
  });

  assert.deepEqual(
    update.scene,
    buildScene(next, defaultTheme, { title: TITLE }),
  );

  assert.equal(update.patch.mode, "patched");

  assert.equal(update.patch.reordered, true);

  assert.equal(update.patch.reused, first.objects.length);

  assert.deepEqual(update.patch.added, []);

  assert.deepEqual(update.patch.updated, []);

  assert.deepEqual(update.patch.removed, []);
});

void test("a theme change updates the header and affected objects", () => {
  const layoutResult = layoutOf(BASE);
  const first = buildScene(layoutResult, defaultTheme, { title: TITLE });
  const background = { ...defaultTheme, background: "#000000" };

  const recolored = patchScene(layoutResult, background, {
    previous: first,
    title: TITLE,
  });

  assert.equal(recolored.patch.header, "updated");

  assert.equal(recolored.patch.reused, first.objects.length);

  assert.deepEqual(recolored.patch.updated, []);

  assert.equal(recolored.scene.background, "#000000");

  const stroke = {
    ...defaultTheme,
    edge: { ...defaultTheme.edge, stroke: "#111827" },
  };

  const edged = patchScene(layoutResult, stroke, {
    previous: first,
    title: TITLE,
  });

  const edgeIds = first.objects
    .filter((object) => object.kind === "path")
    .map((object) => object.id);

  assert.equal(edged.patch.header, "updated");

  assert.deepEqual(edged.patch.updated, edgeIds);

  for (const id of edgeIds) {
    assert.equal(objectById(edged.scene, id).stroke, "#111827");
  }
});

void test("an empty scene rebuilds once and then reuses", () => {
  const empty = "graph {\n}\n";
  const layoutResult = layoutOf(empty);
  const first = patchScene(layoutResult, defaultTheme);

  const second = patchScene(layoutResult, defaultTheme, {
    previous: first.scene,
  });

  assert.deepEqual(first.scene, buildScene(layoutResult, defaultTheme));

  assert.deepEqual(first.patch.added, []);

  assert.equal(first.patch.mode, "rebuilt");

  assert.equal(second.patch.mode, "reused");

  assert.equal(second.patch.reused, 0);

  assert.deepEqual(second.patch.order, []);
});

void test("scene ids are unique and follow the semantic mapping", () => {
  const scene = sceneOf(readExample("order-system.draw"));
  const ids = idsOf(scene);

  assert.equal(new Set(ids).size, ids.length);

  assert.ok(ids.includes("node:customer"));

  assert.ok(ids.includes("label:customer"));

  assert.ok(ids.includes("group:backend"));

  assert.ok(ids.includes("group-label:backend"));

  assert.ok(scene.objects.some((object) => object.id.startsWith("edge:")));

  assert.ok(
    scene.objects.some((object) => object.id.startsWith("edge-label:")),
  );
});

void test("a scripted edit sequence equals a cold scene after every step", () => {
  const steps = [
    BASE.replace('service "A"', 'service "A" with critical'),
    BASE.replace('service "A"', 'service "A" with critical').replace(
      '"A"',
      '"Alpha"',
    ),
    BASE.replace('"read"', '"load"'),
    BASE.replace('group "Group"', 'group "Backend"'),
    BASE.replace(/\n}\n$/, '\n  x: note "X"\n}\n'),
  ];

  let previous: SceneGraph | undefined;

  for (const source of steps) {
    const layoutResult = layoutOf(source);

    const update = patchScene(layoutResult, defaultTheme, {
      ...(previous === undefined ? {} : { previous }),
      title: TITLE,
    });

    assert.deepEqual(
      update.scene,
      buildScene(layoutResult, defaultTheme, { title: TITLE }),
    );

    previous = update.scene;
  }

  assert.ok(previous);
});
