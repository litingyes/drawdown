import test from "node:test";
import assert from "node:assert/strict";
import { compileText } from "@drawdown/compiler";
import { type LayoutResult } from "@drawdown/layout";
import { PipelineSession, present } from "@drawdown/pipeline";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import { defaultTheme } from "@drawdown/theme";

const registry = createRegistry(builtinVocabularies());
const PATH = "geometry.draw";

const BASE = [
  'graph "Geometry" {',
  '  theme "Compact" {',
  "    geometry: {",
  "      fontSize: 20,",
  "      labelFontSize: 16,",
  "      nodeGap: 20,",
  "      layerGap: 60,",
  "      padding: 16,",
  "      groupPadding: 10,",
  "      groupTitleHeight: 18,",
  "      minNodeWidth: 200,",
  "      nodeHeight: 80",
  "    }",
  "  }",
  '  theme "Roomy" {',
  '    extends: "Compact"',
  "    geometry: { nodeHeight: 96 }",
  "  }",
  '  a: service "A"',
  '  b: database "Database"',
  '  a -> b: "read"',
  "}",
  "",
].join("\n");

function compiled(source = BASE, strict = false) {
  const result = compileText(source, { path: PATH, strict });

  assert.equal(result.state.status, "valid");

  return result;
}

function cold(source = BASE, theme?: string) {
  return present(compiled(source), {
    registry,
    ...(theme === undefined ? {} : { theme }),
  });
}

function rendered(source = BASE, theme?: string) {
  const result = cold(source, theme);

  assert.equal(result.status, "rendered");

  if (result.status !== "rendered") throw new Error("unreachable");

  return result;
}

function nodeOf(layout: LayoutResult, id: string) {
  const node = layout.nodes.find((candidate) => candidate.id === id);

  assert.ok(node);

  return node;
}

function assertSameChain(session: PipelineSession, strict = false) {
  const expected = present(compileText(session.text, { path: PATH, strict }), {
    registry,
  });

  assert.equal(expected.status, "rendered");

  if (expected.status !== "rendered") throw new Error("unreachable");

  assert.deepEqual(session.result.view, expected.view);

  assert.deepEqual(session.result.layout, expected.layout);

  assert.deepEqual(session.result.scene, expected.scene);

  assert.deepEqual(session.result.theme, expected.theme);
}

void test("a declared geometry theme changes layout but not the view", () => {
  const compact = rendered();
  const plain = rendered(BASE, "default");

  assert.equal(compact.theme.geometry.nodeHeight, 80);

  assert.equal(plain.theme.geometry.nodeHeight, 48);

  const compactNode = nodeOf(compact.layout, "a");
  const plainNode = nodeOf(plain.layout, "a");

  assert.equal(compactNode.height, 80);

  assert.ok(compactNode.width >= 200);

  assert.equal(plainNode.height, 48);

  assert.ok(plainNode.width < compactNode.width);

  assert.deepEqual(compact.view, plain.view);

  assert.notDeepEqual(compact.layout, plain.layout);
});

void test("a selected theme inherits geometry from its base", () => {
  const roomy = rendered(BASE, "Roomy");

  assert.equal(roomy.theme.geometry.nodeHeight, 96);

  assert.equal(roomy.theme.geometry.fontSize, 20);

  assert.equal(roomy.theme.geometry.minNodeWidth, 200);

  assert.equal(nodeOf(roomy.layout, "a").height, 96);
});

void test("an explicit Theme object carries its geometry into layout", () => {
  const theme = {
    ...defaultTheme,
    geometry: {
      ...defaultTheme.geometry,
      nodeHeight: 70,
      minNodeWidth: 180,
    },
  };

  const result = present(compiled(), { registry, theme });

  assert.equal(result.status, "rendered");

  if (result.status !== "rendered") throw new Error("unreachable");

  assert.equal(result.theme, theme);

  const node = nodeOf(result.layout, "a");

  assert.equal(node.height, 70);

  assert.ok(node.width >= 180);
});

void test("a layout geometry edit recomputes the layout and a cold chain", () => {
  const session = new PipelineSession(BASE, { path: PATH });

  assertSameChain(session);

  const update = session.setText(
    BASE.replace("nodeHeight: 80", "nodeHeight: 90"),
  );

  assert.equal(update.stats.layout, "recomputed");

  assert.equal(update.stats.mode, "relaid");

  assert.ok(update.layout);

  assert.equal(nodeOf(update.layout, "a").height, 90);

  assertSameChain(session);
});

void test("a label font edit reuses the layout and patches the scene", () => {
  const session = new PipelineSession(BASE, { path: PATH });
  const before = session.result.layout;

  const update = session.setText(
    BASE.replace("labelFontSize: 16", "labelFontSize: 24"),
  );

  assert.equal(update.stats.layout, "reused");

  assert.equal(update.stats.scene, "patched");

  assert.deepEqual(update.layout, before);

  const label = update.scene?.objects.find((object) =>
    object.id.startsWith("edge-label:"),
  );

  assert.equal(label?.fontSize, 24);

  assertSameChain(session);
});

void test("invalid geometry fails Strict and clears the presentation", () => {
  const broken = BASE.replace("nodeHeight: 80", "nodeHeight: 0");

  const strict = compileText(broken, { path: PATH, strict: true });

  assert.equal(strict.state.status, "invalid");

  assert.ok(
    strict.state.diagnostics.some(
      (diagnostic) =>
        diagnostic.code === "W_THEME_INVALID" &&
        diagnostic.severity === "error",
    ),
  );

  const session = new PipelineSession(BASE, { path: PATH, strict: true });
  const update = session.setText(broken);

  assert.equal(update.stats.mode, "invalid");

  assert.equal(update.view, undefined);

  assert.equal(update.layout, undefined);

  assert.equal(update.scene, undefined);

  const recovered = session.setText(BASE);

  assert.equal(recovered.stats.mode, "full");

  assertSameChain(session, true);
});
