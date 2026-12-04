import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compileText } from "@drawdown/compiler";
import { layout } from "@drawdown/layout";
import { buildScene, renderSvg } from "@drawdown/renderer";
import { defaultTheme, type Theme } from "@drawdown/theme";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import { project } from "@drawdown/view";

const registry = createRegistry(builtinVocabularies());

function sceneOf(source: string, theme: Theme = defaultTheme) {
  const result = compileText(source, { path: "test.draw" });

  assert.equal(result.state.status, "valid");

  if (result.state.status !== "valid") throw new Error("unreachable");

  const projection = project(result.state.document, { registry });
  const layoutResult = layout(projection);

  return buildScene(layoutResult, theme, {
    title: result.ast.graph?.name,
  });
}

function readFile(relative: string) {
  return readFileSync(new URL(`../../${relative}`, import.meta.url), "utf8");
}

void test("svg output carries semantic ids, a title and arrow markers", () => {
  const svg = renderSvg(sceneOf('graph "G" {\n  a -> b\n}\n'));

  assert.match(svg, /<svg /);

  assert.match(svg, /<title>G<\/title>/);

  assert.match(svg, /id="dd-arrow"/);

  assert.match(svg, /data-semantic-id="a"/);

  assert.match(svg, /marker-end="url\(#dd-arrow\)"/);
});

void test("labels are XML-escaped", () => {
  const svg = renderSvg(sceneOf('graph {\n  a: service "A & B <C>"\n}\n'));

  assert.match(svg, /A &amp; B &lt;C&gt;/);

  assert.doesNotMatch(svg, /A & B <C>/);
});

void test("the critical trait changes the stroke color", () => {
  const scene = sceneOf('graph {\n  api: service "API" with critical\n}\n');
  const shape = scene.objects.find((object) => object.id === "node:api");

  assert.equal(shape?.stroke, "#dc2626");
});

void test("theme geometry controls node and label text sizes", () => {
  const theme: Theme = {
    ...defaultTheme,
    geometry: { ...defaultTheme.geometry, fontSize: 20, labelFontSize: 16 },
  };

  const scene = sceneOf(
    'graph "G" {\n  g: group "Group" {\n    a: service "A"\n  }\n  b: service "B"\n  g.a -> b: "read"\n}\n',
    theme,
  );

  const nodeLabel = scene.objects.find((object) => object.id === "label:g.a");

  const edgeLabel = scene.objects.find((object) =>
    object.id.startsWith("edge-label:"),
  );

  const groupLabel = scene.objects.find((object) =>
    object.id.startsWith("group-label:"),
  );

  assert.equal(nodeLabel?.fontSize, 20);

  assert.equal(edgeLabel?.fontSize, 16);

  assert.equal(edgeLabel?.bounds.height, 27);

  assert.equal(groupLabel?.fontSize, 16);

  assert.equal(groupLabel?.bounds.height, 27);
});

void test("groups are rendered before nodes", () => {
  const scene = sceneOf(
    'graph {\n  backend: group "Backend" {\n    api: service "API"\n  }\n}\n',
  );

  const groupIndex = scene.objects.findIndex(
    (object) => object.id === "group:backend",
  );

  const nodeIndex = scene.objects.findIndex(
    (object) => object.id === "node:backend.api",
  );

  assert.ok(groupIndex >= 0);

  assert.ok(nodeIndex > groupIndex);
});

void test("rendering is deterministic", () => {
  const source = readFile("examples/order-system.draw");

  assert.equal(renderSvg(sceneOf(source)), renderSvg(sceneOf(source)));
});

void test("edge labels do not cover nodes in the reference examples", () => {
  for (const name of ["order-system.draw", "architecture.draw"]) {
    const scene = sceneOf(readFile(`examples/${name}`));

    const shapes = scene.objects.filter(
      (object) =>
        object.kind !== "text" &&
        object.kind !== "path" &&
        object.kind !== "group",
    );

    const labels = scene.objects.filter(
      (object) => object.kind === "text" && object.background !== undefined,
    );

    for (const label of labels) {
      for (const shape of shapes) {
        const first = label.bounds;
        const second = shape.bounds;

        const overlaps =
          first.x < second.x + second.width &&
          second.x < first.x + first.width &&
          first.y < second.y + second.height &&
          second.y < first.y + first.height;

        assert.ok(!overlaps, `${name}: ${label.id} covers ${shape.id}`);
      }
    }
  }
});

void test("order-system matches the checked-in golden SVG", () => {
  const source = readFile("examples/order-system.draw");
  const expected = readFile("examples/expected/order-system.svg");

  assert.equal(renderSvg(sceneOf(source)), expected);
});

void test("a theme maps a semantic type to a different scene shape", () => {
  const service = defaultTheme.types["graph:service"];

  assert.ok(service);

  const theme: Theme = {
    ...defaultTheme,
    types: {
      ...defaultTheme.types,
      "graph:service": { ...service, shape: "diamond" },
    },
  };

  const scene = sceneOf('graph "G" {\n  a: service "A"\n}\n', theme);
  const node = scene.objects.find((object) => object.id === "node:a");

  assert.equal(node?.kind, "diamond");

  const plain = sceneOf('graph "G" {\n  a: service "A"\n}\n');

  assert.equal(
    plain.objects.find((object) => object.id === "node:a")?.kind,
    "rect",
  );
});

void test("theme-provided paint values cannot inject svg attributes", () => {
  const service = defaultTheme.types["graph:service"];

  assert.ok(service);

  const theme: Theme = {
    ...defaultTheme,
    background: 'x" onload="alert(1)',
    edge: { ...defaultTheme.edge, stroke: 'y" onload="alert(2)' },
    types: {
      ...defaultTheme.types,
      "graph:service": {
        ...service,
        fill: '<script>&"',
        textColor: 'z"><img src=x onerror=alert(3)>',
      },
    },
  };

  const svg = renderSvg(sceneOf('graph "G" {\n  a: service "A"\n}\n', theme));

  assert.doesNotMatch(svg, / onload="alert/);

  assert.doesNotMatch(svg, /<img /);

  assert.match(svg, /&lt;script&gt;&amp;&quot;/);

  assert.match(svg, /fill="x&quot; onload=&quot;alert\(1\)"/);
});
