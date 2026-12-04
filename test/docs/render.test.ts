import assert from "node:assert/strict";
import test from "node:test";
import {
  formatSource,
  renderSource,
} from "../../docs/.vitepress/lib/drawdown.ts";
import { THEMES } from "../../docs/.vitepress/lib/themes.ts";

const SIMPLE = `graph "Simple" {\n  a: service "A"\n  b: database "B"\n  a -> b: "read"\n}\n`;

void test("a valid document renders a deterministic svg", () => {
  const first = renderSource(SIMPLE);
  const second = renderSource(SIMPLE);

  assert.equal(first.status, "valid");

  assert.ok(first.svg?.startsWith("<svg"));

  assert.ok((first.width ?? 0) > 0);

  assert.ok((first.height ?? 0) > 0);

  assert.equal(first.svg, second.svg);
});

void test("inspect returns the document and its source locations", () => {
  const result = renderSource(SIMPLE, {
    include: { document: true, locations: true },
  });

  assert.ok(result.document);

  assert.equal(result.locations?.length, 3);

  assert.deepEqual(
    result.locations?.map((location) => location.id),
    ["a", "b", "~e:a->b"],
  );
});

void test("invalid and incomplete documents do not render", () => {
  const invalid = renderSource(`graph "Broken" {\n  a: group "A" {\n`);

  const incomplete = renderSource(
    `graph "Partial" {\n  a -> unknown.node\n}\n`,
  );

  assert.equal(invalid.status, "invalid");

  assert.equal(invalid.svg, undefined);

  assert.equal(invalid.diagnostics[0]?.code, "E_UNCLOSED_BLOCK");

  assert.equal(incomplete.status, "incomplete");

  assert.equal(incomplete.svg, undefined);

  assert.equal(incomplete.diagnostics[0]?.code, "W_UNRESOLVED_REFERENCE");
});

void test("directions produce different geometry", () => {
  const source = `graph "D" {\n  a: service "A"\n  b: database "B"\n  c: queue "C"\n  a -> b -> c\n}\n`;
  const right = renderSource(source, { direction: "right" });
  const left = renderSource(source, { direction: "left" });
  const down = renderSource(source, { direction: "down" });

  assert.equal(right.layout?.direction, "right");

  assert.equal(left.layout?.direction, "left");

  assert.equal(down.layout?.direction, "down");

  assert.notDeepEqual(
    right.layout?.nodes.map((node) => node.x),
    left.layout?.nodes.map((node) => node.x),
  );

  assert.notEqual(right.width, down.width);
});

void test("the blueprint theme keeps layout and changes paint", () => {
  const plain = renderSource(SIMPLE);
  const blueprint = renderSource(SIMPLE, { theme: "blueprint" });

  assert.deepEqual(plain.layout, blueprint.layout);

  assert.notEqual(plain.svg, blueprint.svg);

  assert.equal(THEMES.blueprint.id, "blueprint");
});

void test("theme geometry changes layout while paint does not", () => {
  const source = `graph "Geometry" {\n  theme "Compact" {\n    geometry: { nodeHeight: 80, minNodeWidth: 200 }\n  }\n  theme "Paint" {\n    background: "#fafafa"\n  }\n  a: service "A"\n  b: database "B"\n  a -> b\n}\n`;

  const compact = renderSource(source);
  const paint = renderSource(source, { theme: "Paint" });
  const plain = renderSource(source, { theme: "default" });

  assert.equal(compact.status, "valid");

  assert.equal(paint.status, "valid");

  const compactNode = compact.layout?.nodes.find((node) => node.id === "a");

  assert.equal(compactNode?.height, 80);

  assert.ok((compactNode?.width ?? 0) >= 200);

  assert.deepEqual(paint.layout, plain.layout);

  assert.notDeepEqual(compact.layout, plain.layout);
});

void test("labels are escaped before reaching the svg", () => {
  const result = renderSource(
    `graph "X" {\n  a: service "A <script>alert(1)</script>"\n}\n`,
  );

  assert.equal(result.status, "valid");

  assert.match(result.svg ?? "", /&lt;script&gt;/);

  assert.doesNotMatch(result.svg ?? "", /<script>/);
});

void test("formatSource formats clean input and refuses broken input", () => {
  const formatted = formatSource(
    `graph"Messy"{a:service"API";b:database"DB"\na->b:"read"}`,
  );

  const broken = formatSource(`graph {`);

  assert.equal(formatted.ok, true);

  assert.equal(
    formatted.text,
    `graph "Messy" {\n  a: service "API"\n  b: database "DB"\n  a -> b: "read"\n}\n`,
  );

  assert.equal(broken.ok, false);

  assert.equal(broken.diagnostics[0]?.code, "E_UNCLOSED_BLOCK");
});

void test("renderSource can select a declared view", () => {
  const source = [
    'graph "V" {',
    '  view "Services" {',
    "    include: [{ type: service }]",
    "  }",
    '  a: service "A"',
    '  b: database "B"',
    "  a -> b",
    "}",
    "",
  ].join("\n");

  const selected = renderSource(source, { view: "Services" });

  assert.equal(selected.status, "valid");

  assert.ok(selected.view);

  assert.deepEqual(
    selected.view?.nodes.map((node) => node.id),
    ["a"],
  );

  const missing = renderSource(source, { view: "Nope" });

  assert.equal(missing.viewError, "Nope");

  assert.equal(missing.svg, undefined);
});

void test("renderSource applies declared themes and reports unknown ones", () => {
  const source = [
    'graph "T" {',
    '  theme "Paper" {',
    '    background: "#fffdf7"',
    "  }",
    '  a: service "A"',
    "}",
    "",
  ].join("\n");

  const auto = renderSource(source);

  assert.equal(auto.status, "valid");

  assert.match(auto.svg ?? "", /#fffdf7/);

  const selected = renderSource(source, { theme: "Paper" });

  assert.equal(selected.svg, auto.svg);

  const missing = renderSource(source, { theme: "Missing" });

  assert.equal(missing.themeError, "Missing");

  assert.equal(missing.svg, undefined);
});
