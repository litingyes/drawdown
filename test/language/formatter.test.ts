import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createSourceFile } from "@drawdown/core";
import { formatDocument, parse } from "@drawdown/language";

function formatText(text: string) {
  const parsed = parse(createSourceFile(text, "test.draw"));

  return formatDocument(parsed.ast);
}

function readExample(relative: string) {
  return readFileSync(
    new URL(`../../examples/${relative}`, import.meta.url),
    "utf8",
  );
}

void test("formatting is idempotent", () => {
  const source = readExample("order-system.draw");
  const once = formatText(source);
  const twice = formatText(once);

  assert.equal(twice, once);
});

void test("formatted examples parse without errors", () => {
  for (const name of [
    "benchmark/01-simple.draw",
    "benchmark/03-nested.draw",
    "benchmark/04-relations.draw",
    "architecture.draw",
  ]) {
    const formatted = formatText(readExample(name));
    const reparsed = parse(createSourceFile(formatted, "formatted.draw"));

    assert.deepEqual(
      reparsed.diagnostics.map((diagnostic) => diagnostic.message),
      [],
      `${name} should stay valid after formatting`,
    );
  }
});

void test("formatter keeps comments", () => {
  const formatted = formatText(
    'graph {\n  // keep me\n  api: service "API"\n}\n',
  );

  assert.match(formatted, /\/\/ keep me/);
});

void test("formatter keeps relationship traits", () => {
  const formatted = formatText('graph {\n  a -> b: "calls" with critical\n}\n');

  assert.match(formatted, /with critical/);

  assert.equal(formatText(formatted), formatted);
});

void test("formatter keeps qualified trait names", () => {
  const formatted = formatText(
    'graph {\n  a: service "A" with demo.audited, critical\n}\n',
  );

  assert.match(formatted, /with demo\.audited, critical/);

  assert.equal(formatText(formatted), formatted);
});

void test("formatter canonicalizes bare-word values", () => {
  const formatted = formatText(
    'graph {\n  a: service "A" {\n    runtime: node\n    tags: [x, y]\n  }\n}\n',
  );

  assert.match(formatted, /runtime: "node"/);

  assert.match(formatted, /tags: \["x", "y"\]/);
});

void test("empty graph formats on one line", () => {
  assert.equal(formatText("graph {}"), "graph {}\n");
});

void test("nodes with only metadata or properties keep their colon", () => {
  for (const source of [
    "graph {\n  a: @deprecated\n}\n",
    'graph {\n  a: { runtime: "node" }\n}\n',
    "graph {\n  a: with critical\n}\n",
  ]) {
    const formatted = formatText(source);
    const reparsed = parse(createSourceFile(formatted, "formatted.draw"));

    assert.deepEqual(
      reparsed.diagnostics.map((diagnostic) => diagnostic.message),
      [],
      `formatted output should parse: ${formatted}`,
    );

    assert.equal(formatText(formatted), formatted);
  }
});

void test("invalid syntax still formats what parsed", () => {
  const formatted = formatText('graph {\n  a: service "A"\n  b ->\n}\n');

  assert.match(formatted, /a: service "A"/);
});

void test("formatter keeps view selectors and groups canonical", () => {
  const source = [
    'graph "G" {',
    '  view "Layers" {',
    "    direction: right",
    "    include: [{ type: service }, { trait: critical }]",
    '    groups: [{ name: "Core", members: [api] }]',
    "  }",
    '  api: service "API"',
    "}",
    "",
  ].join("\n");

  const formatted = formatText(source);

  assert.match(
    formatted,
    /include: \[\{ type: "service" \}, \{ trait: "critical" \}\]/,
  );

  assert.match(formatted, /groups: \[\{ name: "Core", members: \["api"\] \}\]/);

  assert.equal(formatText(formatted), formatted);

  assert.deepEqual(
    parse(createSourceFile(formatted, "formatted.draw")).diagnostics,
    [],
  );
});

void test("theme blocks stay valid and idempotent after formatting", () => {
  const source = [
    'graph "Theme" {',
    '  theme "Paper" {',
    '    background: "#fffdf7"',
    '    types: { service: { fill: "#eef2ff", shape: diamond } }',
    '    traits: { critical: { stroke: "#b91c1c" } }',
    "  }",
    '  a: service "A" with critical',
    "}",
    "",
  ].join("\n");

  const once = formatText(source);

  assert.equal(formatText(once), once);

  const reparsed = parse(createSourceFile(once, "formatted.draw"));

  assert.deepEqual(
    reparsed.diagnostics.map((diagnostic) => diagnostic.message),
    [],
  );
});
