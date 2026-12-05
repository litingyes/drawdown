import assert from "node:assert/strict";
import test from "node:test";
import { compileText } from "@drawdown/compiler";
import {
  createIconRegistry,
  parseIconPack,
  type IconifyJSON,
} from "@drawdown/icons";
import { PipelineSession, present } from "@drawdown/pipeline";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";

const registry = createRegistry(builtinVocabularies());

const pack: IconifyJSON = {
  prefix: "test",
  width: 16,
  height: 16,
  icons: {
    server: {
      body: '<rect x="0" y="0" width="16" height="16" fill="currentColor"/>',
    },
    database: { body: '<circle cx="8" cy="8" r="8" fill="currentColor"/>' },
  },
};

const parsed = parseIconPack("test", pack);

assert.equal(parsed.status, "ok");

const icons =
  parsed.status === "ok" ? createIconRegistry([parsed.pack]) : undefined;

if (icons === undefined) throw new Error("unreachable");

function compiled(source: string) {
  return compileText(source, { path: "assets.draw", registry });
}

function rendered(source: string) {
  const result = present(compiled(source), { registry, icons });

  assert.equal(result.status, "rendered");

  if (result.status !== "rendered") throw new Error("unreachable");

  return result;
}

void test("an icon property becomes a scene glyph", () => {
  const result = rendered(`graph "G" {
  api: service "API" { icon: "test:server" }
}`);

  assert.ok(result.scene.objects.some((object) => object.id === "icon:api"));

  assert.equal(
    result.scene.objects.some((object) => object.id === "node:api"),
    false,
  );
});

void test("a type icon in the theme applies when the node has none", () => {
  const result = rendered(`graph "G" {
  theme "Assets" {
    types: { database: { icon: "test:database", iconForm: "circle" } }
  }
  db: database "DB"
}`);

  assert.ok(result.scene.objects.some((object) => object.id === "node:db"));

  assert.ok(result.scene.objects.some((object) => object.id === "icon:db"));
});

void test("none suppresses a theme icon and keeps the type shape", () => {
  const result = rendered(`graph "G" {
  theme "Assets" {
    types: { database: { icon: "test:database" } }
  }
  db: database "DB" { icon: "none" }
}`);

  assert.equal(
    result.scene.objects.some((object) => object.id === "icon:db"),
    false,
  );

  assert.equal(
    result.scene.objects.find((object) => object.id === "node:db")?.kind,
    "cylinder",
  );
});

void test("an image wins over an icon and reports the conflict", () => {
  const result = rendered(`graph "G" {
  shot: node "Shot" { icon: "test:server", image: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB" }
}`);

  assert.ok(result.scene.objects.some((object) => object.id === "image:shot"));

  assert.ok(result.warnings.some((item) => item.code === "W_ICON_INVALID"));
});

void test("an unknown icon warns but still sizes the node", () => {
  const result = rendered(`graph "G" {
  api: service "API" { icon: "missing:icon" }
}`);

  const glyph = result.scene.objects.find((object) => object.id === "icon:api");

  assert.ok(glyph);

  assert.ok(
    result.warnings.some(
      (item) =>
        item.code === "W_ICON_UNKNOWN" && item.message.includes("missing:icon"),
    ),
  );

  assert.ok(result.layout.nodes.find((node) => node.id === "api")?.asset);
});

void test("warnings carry a source span when the element has one", () => {
  const result = rendered(`graph "G" {
  api: service "API" { icon: "missing:icon" }
}`);

  const warning = result.warnings.find(
    (item) => item.code === "W_ICON_UNKNOWN",
  );

  assert.ok(warning);

  assert.ok(warning.span);
});

void test("a session relayouts when an icon property changes", () => {
  const session = new PipelineSession(
    `graph "G" {
  api: service "API"
  db: database "DB"
  api -> db
}`,
    { registry, icons },
  );

  assert.equal(
    session.result.scene?.objects.some((o) => o.id === "icon:api"),
    false,
  );

  const update = session.setText(`graph "G" {
  api: service "API" { icon: "test:server" }
  db: database "DB"
  api -> db
}`);

  assert.equal(update.stats.layout, "recomputed");

  assert.ok(update.scene?.objects.some((object) => object.id === "icon:api"));
});

function themeSource(theme: string) {
  return `graph "G" {
  ${theme}
  db: database "DB"
}`;
}

void test("a theme icon change is a relayout in a session", () => {
  const session = new PipelineSession(themeSource(""), { registry, icons });

  session.setText(
    themeSource(
      'theme "Assets" { types: { database: { icon: "test:database" } } }',
    ),
  );

  const update = session.setText(
    themeSource(
      'theme "Assets" { types: { database: { icon: "test:database", iconForm: "circle" } } }',
    ),
  );

  assert.equal(update.stats.layout, "recomputed");

  assert.equal(update.stats.scene, "patched");
});

void test("paint-only theme changes reuse the layout", () => {
  const session = new PipelineSession(
    `graph "G" {
  api: service "API" { icon: "test:server" }
}`,
    { registry, icons },
  );

  const update = session.setText(`graph "G" {
  theme "Paint" { background: "#fafafa" }
  api: service "API" { icon: "test:server" }
}`);

  assert.equal(update.stats.layout, "reused");
});
