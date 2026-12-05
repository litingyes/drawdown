import assert from "node:assert/strict";
import test from "node:test";
import { compileText } from "@drawdown/compiler";
import {
  createIconRegistry,
  parseIconPack,
  type IconifyJSON,
} from "@drawdown/icons";
import { layout, type NodeAssetPlan } from "@drawdown/layout";
import {
  buildScene,
  patchScene,
  renderSvg,
  type SceneWarning,
} from "@drawdown/renderer";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import { defaultTheme } from "@drawdown/theme";
import { project } from "@drawdown/view";

const pack: IconifyJSON = {
  prefix: "test",
  width: 24,
  height: 24,
  icons: {
    box: {
      body: '<rect x="2" y="2" width="20" height="20" fill="currentColor"/><script>alert(1)</script>',
    },
  },
};

const parsed = parseIconPack("test", pack);

assert.equal(parsed.status, "ok");

const icons =
  parsed.status === "ok" ? createIconRegistry([parsed.pack]) : undefined;

if (icons === undefined) throw new Error("unreachable");

const registry = createRegistry(builtinVocabularies());

function viewOf(source: string) {
  const result = compileText(source, { path: "renderer.draw" });

  assert.equal(result.state.status, "valid");

  if (result.state.status !== "valid") throw new Error("unreachable");

  return project(result.state.document, { registry });
}

function sceneOf(
  source: string,
  assets: Readonly<Record<string, NodeAssetPlan>>,
  options: {
    readonly externalImages?: boolean;
    readonly warnings?: SceneWarning[];
  } = {},
) {
  const projected = viewOf(source);
  const laid = layout(projected, { assets });

  return {
    laid,
    scene: buildScene(laid, defaultTheme, {
      icons,
      externalImages: options.externalImages ?? true,
      onWarning: (warning) => options.warnings?.push(warning),
    }),
  };
}

const ICON: NodeAssetPlan = {
  kind: "icon",
  reference: "test:box",
  form: "none",
  position: "bottom",
  iconSize: 48,
};

void test("an unframed icon node draws the glyph and its label", () => {
  const { scene } = sceneOf(`graph "G" { api: service "API" }`, { api: ICON });

  const glyph = scene.objects.find((object) => object.id === "icon:api");
  const label = scene.objects.find((object) => object.id === "label:api");

  assert.equal(glyph?.kind, "icon");

  assert.equal(glyph?.decorative, false);

  assert.deepEqual(glyph?.bounds, { x: 40, y: 40, width: 48, height: 48 });

  assert.ok(label);

  assert.equal(label?.bounds.y, 94);
});

void test("a framed icon draws a frame and hides the glyph from a11y", () => {
  const { scene } = sceneOf(`graph "G" { api: service "API" }`, {
    api: { ...ICON, form: "rounded" },
  });

  const frame = scene.objects.find((object) => object.id === "node:api");
  const glyph = scene.objects.find((object) => object.id === "icon:api");

  assert.equal(frame?.kind, "rect");

  assert.equal(frame?.radius, 5);

  assert.equal(glyph?.decorative, true);

  assert.equal(frame?.a11y?.label, "API");
});

void test("a circle frame uses an ellipse", () => {
  const { scene } = sceneOf(`graph "G" { api: service "" }`, {
    api: { ...ICON, form: "circle" },
  });

  assert.equal(
    scene.objects.find((object) => object.id === "node:api")?.kind,
    "ellipse",
  );

  assert.equal(
    scene.objects.some((object) => object.id === "label:api"),
    false,
  );
});

void test("a top label sits above the box", () => {
  const { scene } = sceneOf(`graph "G" { api: service "API" }`, {
    api: { ...ICON, position: "top" },
  });

  const glyph = scene.objects.find((object) => object.id === "icon:api");
  const label = scene.objects.find((object) => object.id === "label:api");

  assert.equal(label?.bounds.y, 40);

  assert.equal(glyph?.bounds.y, 66);
});

void test("an image node draws an image or a placeholder", () => {
  const image = sceneOf(`graph "G" { shot: node "Shot" }`, {
    shot: {
      kind: "image",
      href: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB",
      position: "bottom",
      width: 96,
      height: 64,
      fit: "contain",
    },
  });

  const object = image.scene.objects.find((item) => item.id === "image:shot");

  assert.equal(object?.kind, "image");

  assert.equal(object?.preserveAspectRatio, "xMidYMid meet");

  const warnings: SceneWarning[] = [];

  const invalid = sceneOf(
    `graph "G" { shot: node "Shot" }`,
    {
      shot: {
        kind: "image",
        href: "javascript:alert(1)",
        position: "bottom",
        width: 80,
        height: 80,
        fit: "stretch",
      },
    },
    { warnings },
  );

  assert.equal(
    invalid.scene.objects.find((item) => item.id === "image-placeholder:shot")
      ?.kind,
    "rect",
  );

  assert.ok(warnings.some((warning) => warning.code === "W_IMAGE_INVALID"));
});

void test("an unknown icon falls back to the unknown glyph", () => {
  const warnings: SceneWarning[] = [];

  const { scene } = sceneOf(
    `graph "G" { api: service "API" }`,
    { api: { ...ICON, reference: "missing:icon" } },
    { warnings },
  );

  const glyph = scene.objects.find((object) => object.id === "icon:api");

  assert.equal(glyph?.kind, "icon");

  assert.deepEqual(glyph?.glyph?.viewBox, [0, 0, 24, 24]);

  assert.ok(
    warnings.some(
      (warning) =>
        warning.code === "W_ICON_UNKNOWN" &&
        warning.reference === "missing:icon",
    ),
  );
});

void test("the svg draws glyphs, images and skips scripts", () => {
  const { scene } = sceneOf(
    `graph "G" {\n  api: service "API"\n  shot: node "Shot"\n}`,
    {
      api: { ...ICON, form: "square" },
      shot: {
        kind: "image",
        href: "https://example.com/a.png",
        position: "bottom",
        width: 80,
        height: 40,
        fit: "stretch",
      },
    },
  );

  const svg = renderSvg(scene);

  assert.match(svg, /<g data-semantic-id="api"/);

  assert.match(svg, /color="#0f172a"/);

  assert.match(svg, /<image [^>]*href="https:\/\/example.com\/a.png"/);

  assert.match(svg, /preserveAspectRatio="none"/);

  assert.match(svg, /aria-hidden="true"/);

  assert.doesNotMatch(svg, /script|alert/);
});

void test("image URLs can be disabled at render time", () => {
  const warnings: SceneWarning[] = [];

  const { scene } = sceneOf(
    `graph "G" { shot: node "Shot" }`,
    {
      shot: {
        kind: "image",
        href: "https://example.com/a.png",
        position: "bottom",
        width: 80,
        height: 80,
        fit: "contain",
      },
    },
    { externalImages: false, warnings },
  );

  assert.equal(
    scene.objects.some((object) => object.id === "image:shot"),
    false,
  );

  assert.ok(warnings.some((warning) => warning.code === "W_IMAGE_INVALID"));
});

void test("asset scenes are deterministic and patch by identity", () => {
  const first = sceneOf(`graph "G" { api: service "API" }`, { api: ICON });
  const second = sceneOf(`graph "G" { api: service "API" }`, { api: ICON });

  assert.equal(renderSvg(first.scene), renderSvg(second.scene));

  const patch = patchScene(first.laid, defaultTheme, {
    icons,
    previous: first.scene,
  });

  assert.equal(patch.patch.mode, "reused");

  assert.equal(patch.scene.objects[0], first.scene.objects[0]);
});
