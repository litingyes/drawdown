import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CompilerSession, compileText } from "@drawdown/compiler";

const PATH = "assembly.draw";

function readExample(relative: string) {
  return readFileSync(
    new URL(`../../examples/${relative}`, import.meta.url),
    "utf8",
  );
}

function assertSameAsFull(
  session: CompilerSession,
  options: { strict?: boolean } = {},
) {
  const full = compileText(session.text, { path: PATH, ...options });
  const result = session.result;

  assert.deepEqual(result.state, full.state);

  assert.deepEqual(result.ast, full.ast);

  assert.deepEqual(result.cst, full.cst);

  assert.deepEqual(result.source, full.source);

  assert.deepEqual(result.locations, full.locations);

  assert.deepEqual(result.references, full.references);

  assert.deepEqual(result.views, full.views);

  assert.deepEqual(result.themes, full.themes);

  assert.deepEqual(result.imports, full.imports);

  return result;
}

function relationshipsOf(session: CompilerSession) {
  const state = session.result.state;

  const model =
    state.status === "valid"
      ? state.document.models["main"]
      : state.draft.models["main"];

  return Object.values(model?.relationships ?? {});
}

function update(
  text: string,
  blink: string,
  replacement: string,
  options: { strict?: boolean } = {},
) {
  const session = new CompilerSession(text, { path: PATH, ...options });
  const start = text.indexOf(blink);

  assert.ok(start >= 0, `expected to find ${blink}`);

  const result = session.update({
    start,
    end: start + blink.length,
    newText: replacement,
  });

  assertSameAsFull(session, options);

  return { session, result };
}

const SMALL = [
  'graph "G" {',
  '  a: service "A"',
  '  b: service "B"',
  "  a -> b",
  "  b -> c",
  "}",
  "",
].join("\n");

void test("inserting a declaration reuses the untouched edge resolutions", () => {
  const { result } = update(
    SMALL,
    '  b: service "B"',
    '  cache: database "Cache"\n  b: service "B"',
  );

  assert.equal(result.stats.mode, "assembled");

  assert.ok(result.stats.assembledStatements > 0);

  assert.ok(result.stats.reusedStatements > result.stats.assembledStatements);
});

void test("removing a referenced declaration turns its edges into implicit nodes", () => {
  const { result } = update(SMALL, '  a: service "A"\n', "");

  assert.equal(result.stats.mode, "assembled");
});

void test("adding a declaration that covers an implicit node re-resolves only that site", () => {
  const text = ['graph "G" {', "  a -> b", "  c -> d", "}", ""].join("\n");

  const { result } = update(text, "  a -> b", '  a: service "A"\n  a -> b');

  assert.equal(result.stats.mode, "assembled");
});

void test("adding an anonymous edge keeps the earlier ids stable", () => {
  const text = [
    'graph "G" {',
    '  a: service "A"',
    '  b: service "B"',
    "  a -> b",
    "}",
    "",
  ].join("\n");

  const start = text.indexOf('  b: service "B"') + '  b: service "B"\n'.length;
  const session = new CompilerSession(text, { path: PATH });

  const result = session.update({
    start,
    end: start,
    newText: "  a -> b\n",
  });

  assert.equal(result.stats.mode, "assembled");

  assertSameAsFull(session);

  const relationships = relationshipsOf(session);

  assert.deepEqual(
    relationships
      .map((relationship) => relationship.id)
      .toSorted((first, second) => first.localeCompare(second)),
    ["~e:a->b", "~e:a->b#1"],
  );
});

void test("removing one parallel anonymous edge renumbers the other to match a full compile", () => {
  const text = [
    'graph "G" {',
    '  a: service "A"',
    '  b: service "B"',
    "  a -> b",
    "  a -> b",
    "}",
    "",
  ].join("\n");

  const line = "  a -> b\n";
  const start = text.indexOf(line);
  const session = new CompilerSession(text, { path: PATH });

  const result = session.update({
    start,
    end: start + line.length,
    newText: "",
  });

  assert.equal(result.stats.mode, "assembled");

  assertSameAsFull(session);

  const relationships = relationshipsOf(session);

  assert.deepEqual(
    relationships.map((relationship) => relationship.id),
    ["~e:a->b"],
  );
});

void test("changing an explicit id re-resolves references that carried the old id", () => {
  const text = [
    'graph "G" {',
    '  a: service "A" {',
    '    id: "x"',
    "  }",
    '  b: service "B"',
    '  c: service "C"',
    "  a -> b",
    "  c -> b",
    "}",
    "",
  ].join("\n");

  const { result } = update(text, 'id: "x"', 'id: "y"');

  assert.equal(result.stats.mode, "assembled");
});

void test("removing a group keeps the outside sites reusable", () => {
  const text = [
    'graph "G" {',
    '  g: group "G" {',
    '    a: service "A"',
    "  }",
    "  c -> d",
    "}",
    "",
  ].join("\n");

  const { result } = update(
    text,
    '  g: group "G" {\n    a: service "A"\n  }\n',
    "",
  );

  assert.equal(result.stats.mode, "assembled");
});

void test("CRLF documents assemble structural edits", () => {
  const text =
    'graph "G" {\r\n  a: service "A"\r\n  b: service "B"\r\n  a -> b\r\n}\r\n';

  const { result } = update(
    text,
    '  b: service "B"',
    '  cache: database "Cache"\r\n  b: service "B"',
  );

  assert.equal(result.stats.mode, "assembled");
});

void test("setText assembles a structural replacement", () => {
  const session = new CompilerSession(SMALL, { path: PATH });

  const next = SMALL.replace(
    '  b: service "B"\n',
    '  cache: database "Cache"\n  b: service "B"\n',
  );

  const result = session.setText(next);

  assert.equal(result.stats.mode, "assembled");

  assertSameAsFull(session);
});

void test("editing a chain rewrites only the chain site", () => {
  const text = [
    'graph "G" {',
    '  a: service "A"',
    "  a -> b -> c",
    "  b -> d",
    "  x -> y",
    "}",
    "",
  ].join("\n");

  const { result } = update(text, "a -> b -> c", "a -> b -> d");

  assert.equal(result.stats.mode, "assembled");
});

void test("renaming a group re-resolves its child sites and reuses the outside ones", () => {
  const text = [
    'graph "G" {',
    '  g: group "G" {',
    '    a: service "A"',
    "    a -> b",
    "  }",
    "  c -> d",
    "}",
    "",
  ].join("\n");

  const { result } = update(text, "g: group", "h: group");

  assert.equal(result.stats.mode, "assembled");
});

void test("a patched edit keeps the resolution graph valid for the next structural edit", () => {
  const text = readExample("order-system.draw");
  const session = new CompilerSession(text, { path: PATH });

  const labelStart = text.indexOf('"Order API"');

  const patched = session.update({
    start: labelStart + 1,
    end: labelStart + '"Order API"'.length - 1,
    newText: "Orders API",
  });

  assert.equal(patched.stats.mode, "patched");

  assertSameAsFull(session);

  const insertStart = session.text.indexOf('  web: application "Web App"');

  const assembled = session.update({
    start: insertStart,
    end: insertStart,
    newText: '  cache: database "Cache"\n',
  });

  assert.equal(assembled.stats.mode, "assembled");

  assertSameAsFull(session);
});

void test("a cached edit keeps the resolution graph valid for the next structural edit", () => {
  const text = readExample("order-system.draw");
  const session = new CompilerSession(text, { path: PATH });

  const cached = session.update({
    start: 0,
    end: 0,
    newText: "// header\n",
  });

  assert.equal(cached.stats.mode, "cached");

  assertSameAsFull(session);

  const insertStart = session.text.indexOf('  web: application "Web App"');

  const assembled = session.update({
    start: insertStart,
    end: insertStart,
    newText: '  cache: database "Cache"\n',
  });

  assert.equal(assembled.stats.mode, "assembled");

  assertSameAsFull(session);
});

void test("assembled, patched and assembled again keep the graph valid", () => {
  const text = readExample("order-system.draw");
  const session = new CompilerSession(text, { path: PATH });

  const insertStart = text.indexOf('  web: application "Web App"');

  const first = session.update({
    start: insertStart,
    end: insertStart,
    newText: '  cache: database "Cache"\n',
  });

  assert.equal(first.stats.mode, "assembled");

  const labelStart = session.text.indexOf('"Order API"');

  const second = session.update({
    start: labelStart + 1,
    end: labelStart + '"Order API"'.length - 1,
    newText: "Orders API",
  });

  assert.equal(second.stats.mode, "patched");

  const edgeStart = session.text.indexOf("  customer -> web");

  const third = session.update({
    start: edgeStart,
    end: edgeStart,
    newText: "  cache -> backend.db\n",
  });

  assert.equal(third.stats.mode, "assembled");

  assertSameAsFull(session);
});

void test("a full fallback re-tracks the graph for the next structural edit", () => {
  const text = readExample("architecture.draw");
  const session = new CompilerSession(text, { path: PATH });

  const viewStart = text.indexOf("direction: right");

  const fallback = session.update({
    start: viewStart,
    end: viewStart + "direction: right".length,
    newText: "direction: left",
  });

  assert.equal(fallback.stats.mode, "full");

  const insertStart = session.text.indexOf("  mobile: application");

  const assembled = session.update({
    start: insertStart,
    end: insertStart,
    newText: '  cache: database "Cache"\n',
  });

  assert.equal(assembled.stats.mode, "assembled");

  assertSameAsFull(session);
});

void test("strict mode still assembles a clean structural edit", () => {
  const { result } = update(
    SMALL,
    '  b: service "B"',
    '  cache: database "Cache"\n  b: service "B"',
    { strict: true },
  );

  assert.equal(result.stats.mode, "assembled");
});

void test("a structure that needs an unresolved dotted reference falls back", () => {
  const text = readExample("architecture.draw");

  const { result } = update(
    text,
    "  mobile -> edge.api",
    "  mobile -> nope.api",
  );

  assert.equal(result.stats.mode, "full");
});

void test("changing a view option falls back to a full resolve", () => {
  const text = readExample("architecture.draw");
  const { result } = update(text, "direction: right", "direction: left");

  assert.equal(result.stats.mode, "full");
});

function topLevelLineStarts(text: string) {
  const starts: number[] = [];
  let offset = 0;

  for (const line of text.split("\n")) {
    if (/^ {2}\S/.test(line) && !/^ {2}\}/.test(line)) starts.push(offset);

    offset += line.length + 1;
  }

  return starts;
}

function structuralFuzz(seed: number, base: string, steps: number) {
  let state = seed >>> 0;

  const random = () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;

    return state / 2 ** 32;
  };

  const session = new CompilerSession(base, { path: PATH });
  const modes = { cached: 0, patched: 0, assembled: 0, full: 0 };

  for (let index = 0; index < steps; index += 1) {
    const starts = topLevelLineStarts(session.text);

    assert.ok(starts.length > 0);

    const start = starts[Math.floor(random() * starts.length)] ?? 0;

    const snippets = [
      `  extra${index}: service "Extra ${index}"\n`,
      `  cache${index}: database "Cache ${index}"\n`,
      `  extra${index} -> customer\n`,
      `  customer -> extra${index}\n`,
      `  group${index}: group "Group ${index}" {\n    inner${index}: service "Inner ${index}"\n  }\n`,
    ];

    const snippet = snippets[Math.floor(random() * snippets.length)] ?? "";

    const result = session.update({ start, end: start, newText: snippet });

    modes[result.stats.mode] += 1;

    assertSameAsFull(session);
  }

  assert.ok(modes.assembled > 0);
}

void test("deterministic structural edits assemble and equal a full compile", () => {
  for (const [index, name] of [
    "order-system.draw",
    "benchmark/03-nested.draw",
    "benchmark/04-relations.draw",
  ].entries()) {
    structuralFuzz(0x6a09_e667 + index, readExample(name), 40);
  }
});
