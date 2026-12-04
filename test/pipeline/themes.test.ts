import test from "node:test";
import assert from "node:assert/strict";
import { compileText } from "@drawdown/compiler";
import { PipelineSession, present } from "@drawdown/pipeline";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import { defaultTheme } from "@drawdown/theme";

const registry = createRegistry(builtinVocabularies());
const PATH = "themes.draw";

const BASE = [
  'graph "Theme" {',
  '  theme "Paper" {',
  '    background: "#fffdf7"',
  '    fontFamily: "Georgia, serif"',
  '    types: { service: { fill: "#eef2ff", shape: "diamond" } }',
  '    traits: { critical: { stroke: "#b91c1c" } }',
  '    edge: { stroke: "#94a3b8" }',
  '    group: { fill: "#f5f5f4" }',
  "  }",
  '  theme "Night" {',
  '    extends: "Paper"',
  '    background: "#0f172a"',
  "  }",
  '  api: service "API" with critical',
  '  db: database "DB"',
  '  api -> db: "read"',
  "}",
  "",
].join("\n");

const PAPER_ONLY = [
  'graph "Theme" {',
  '  theme "Paper" {',
  '    background: "#fffdf7"',
  "  }",
  '  api: service "API"',
  '  db: database "DB"',
  "  api -> db",
  "}",
  "",
].join("\n");

function compiled(source = BASE) {
  const result = compileText(source, { path: PATH });

  assert.equal(result.state.status, "valid");

  return result;
}

function cold(source: string, theme?: string) {
  return present(compiled(source), {
    registry,
    ...(theme === undefined ? {} : { theme }),
  });
}

function assertSameChain(session: PipelineSession, theme?: string) {
  const expected = cold(session.text, theme);

  assert.equal(expected.status, "rendered");

  if (expected.status !== "rendered") throw new Error("unreachable");

  assert.deepEqual(session.result.view, expected.view);

  assert.deepEqual(session.result.layout, expected.layout);

  assert.deepEqual(session.result.scene, expected.scene);

  assert.deepEqual(session.result.theme, expected.theme);
}

void test("the first declared theme is applied by default", () => {
  const rendered = cold(BASE);

  assert.equal(rendered.status, "rendered");

  if (rendered.status !== "rendered") throw new Error("unreachable");

  assert.equal(rendered.theme.id, "Paper");

  assert.equal(rendered.scene.background, "#fffdf7");

  const node = rendered.scene.objects.find(
    (object) => object.id === "node:api",
  );

  assert.equal(node?.kind, "diamond");

  const defaultRender = cold(BASE, "default");

  assert.equal(defaultRender.status, "rendered");

  if (defaultRender.status !== "rendered") throw new Error("unreachable");

  assert.deepEqual(rendered.layout, defaultRender.layout);

  assert.notEqual(rendered.scene.background, defaultRender.scene.background);
});

void test("a declared name, id and built-in are selectable", () => {
  for (const [selector, expected] of [
    ["Night", "Night"],
    ["theme-2", "Night"],
    ["blueprint", "blueprint"],
  ] as const) {
    const rendered = cold(BASE, selector);

    assert.equal(rendered.status, "rendered");

    if (rendered.status !== "rendered") throw new Error("unreachable");

    assert.equal(rendered.theme.id, expected);
  }
});

void test("an unknown theme is a caller error", () => {
  assert.deepEqual(present(compiled(), { registry, theme: "Missing" }), {
    status: "unknown-theme",
    selector: "Missing",
  });
});

void test("an explicit Theme object overrides document themes", () => {
  const rendered = cold(BASE, undefined);
  const direct = present(compiled(), { registry, theme: defaultTheme });

  assert.equal(rendered.status, "rendered");

  assert.equal(direct.status, "rendered");

  if (rendered.status !== "rendered" || direct.status !== "rendered") {
    throw new Error("unreachable");
  }

  assert.equal(direct.theme, defaultTheme);

  assert.equal(direct.scene.background, "#ffffff");

  assert.deepEqual(rendered.layout, direct.layout);
});

void test("a session resolves the document theme on every update", () => {
  const session = new PipelineSession(BASE, { path: PATH });

  assert.equal(session.result.theme?.id, "Paper");

  assertSameChain(session);

  const edited = session.setText(BASE.replace("#fffdf7", "#eeeeee"));

  assert.equal(edited.theme?.background, "#eeeeee");

  assert.equal(edited.stats.layout, "reused");

  assert.equal(edited.stats.scene, "patched");

  assertSameChain(session);
});

void test("a paint-only theme never changes the view or the layout", () => {
  const session = new PipelineSession(BASE, { path: PATH });

  const before = session.result;

  session.setText(BASE.replace('shape: "diamond"', 'shape: "cylinder"'));

  assert.deepEqual(session.result.view, before.view);

  assert.deepEqual(session.result.layout, before.layout);

  assert.equal(
    session.result.scene?.objects.find((object) => object.id === "node:api")
      ?.kind,
    "cylinder",
  );
});

void test("a missing selected theme clears the presentation and recovers", () => {
  const session = new PipelineSession(BASE, { path: PATH, theme: "Night" });

  assert.equal(session.result.theme?.id, "Night");

  assertSameChain(session, "Night");

  const removed = session.setText(PAPER_ONLY);

  assert.equal(removed.stats.mode, "no-theme");

  assert.equal(removed.theme, undefined);

  assert.equal(removed.view, undefined);

  assert.equal(removed.layout, undefined);

  assert.equal(removed.scene, undefined);

  assert.deepEqual(removed.themeError, {
    code: "unknown-theme",
    selector: "Night",
  });

  const recovered = session.setText(BASE);

  assert.equal(recovered.stats.mode, "full");

  assert.equal(recovered.theme?.id, "Night");

  assertSameChain(session, "Night");
});

void test("a theme declared later resolves when it appears", () => {
  const session = new PipelineSession(PAPER_ONLY, {
    path: PATH,
    theme: "Night",
  });

  assert.equal(session.result.state.status, "valid");

  assert.equal(session.result.themeError?.code, "unknown-theme");

  const found = session.setText(BASE);

  assert.equal(found.theme?.id, "Night");

  assert.equal(found.themeError, undefined);

  assertSameChain(session, "Night");
});

void test("a fixed Theme object ignores document theme edits", () => {
  const session = new PipelineSession(BASE, {
    path: PATH,
    theme: defaultTheme,
  });

  assert.equal(session.result.theme, defaultTheme);

  session.setText(BASE.replace("#fffdf7", "#eeeeee"));

  assert.equal(session.result.theme, defaultTheme);

  assert.equal(session.result.scene?.background, "#ffffff");

  assertSameChain(session, "default");
});
