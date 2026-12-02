import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createSourceFile } from "@drawdown/core";
import {
  IncrementalParser,
  parse,
  printCst,
  tokensOf,
  verifyCst,
} from "@drawdown/language";

const PATH = "incremental.draw";

function readExample(relative: string) {
  return readFileSync(
    new URL(`../../examples/${relative}`, import.meta.url),
    "utf8",
  );
}

function assertMatchesFull(parser: IncrementalParser) {
  const text = parser.text;
  const result = parser.result;
  const full = parse(createSourceFile(text, PATH));

  assert.equal(printCst(result.cst), text);

  assert.deepEqual(verifyCst(result.cst, text), []);

  assert.deepEqual(tokensOf(result.cst), result.tokens);

  assert.deepEqual(result.tokens, full.tokens);

  assert.deepEqual(result.ast, full.ast);

  assert.deepEqual(result.diagnostics, full.diagnostics);

  return result;
}

function changeOf(text: string, needle: string, replacement: string) {
  const start = text.indexOf(needle);

  assert.ok(start >= 0, `expected to find ${needle}`);

  return { start, end: start + needle.length, newText: replacement };
}

void test("an edit inside the body reuses the untouched statements", () => {
  const text = readExample("architecture.draw");
  const parser = new IncrementalParser(text, PATH);
  const result = parser.update(changeOf(text, '"Mobile App"', '"Mobile"'));

  assert.equal(result.stats.mode, "incremental");

  assert.ok(result.stats.reusedStatements > 0);

  assert.ok(result.stats.reparsedStatements < 17);

  assertMatchesFull(parser);
});

void test("comments in the body are reparsed with the adjacent statements", () => {
  const text = readExample("architecture.draw");
  const parser = new IncrementalParser(text, PATH);
  const start = text.indexOf('  mobile: application "Mobile App"');

  const result = parser.update({
    start,
    end: start,
    newText: "  // the client entry point\n",
  });

  assert.equal(result.stats.mode, "incremental");

  assertMatchesFull(parser);
});

void test("a new statement can be appended before the graph closes", () => {
  const text = readExample("order-system.draw");
  const parser = new IncrementalParser(text, PATH);
  const start = text.lastIndexOf("}");

  const result = parser.update({
    start,
    end: start,
    newText: '  cache: database "Cache"\n',
  });

  assert.equal(result.stats.mode, "incremental");

  const actual = assertMatchesFull(parser);

  assert.ok(
    actual.ast.graph?.body.some((statement) => statement.kind === "node"),
  );
});

void test("a statement can be deleted without reparsing the whole document", () => {
  const text = readExample("architecture.draw");
  const parser = new IncrementalParser(text, PATH);
  const line = "  core.identity -- data.cache\n";
  const start = text.indexOf(line);

  const result = parser.update({
    start,
    end: start + line.length,
    newText: "",
  });

  assert.equal(result.stats.mode, "incremental");

  assertMatchesFull(parser);
});

void test("header and footer edits fall back to a full parse", () => {
  const text = readExample("order-system.draw");

  for (const change of [
    changeOf(text, '"Order System"', '"Orders"'),
    {
      start: text.length,
      end: text.length,
      newText: "// trailing\n",
    },
  ]) {
    const parser = new IncrementalParser(text, PATH);
    const result = parser.update(change);

    assert.equal(result.stats.mode, "full");

    assertMatchesFull(parser);
  }
});

void test("a malformed edit falls back and stays lossless", () => {
  const text = readExample("order-system.draw");
  const parser = new IncrementalParser(text, PATH);
  const start = text.indexOf("  customer: person");

  const result = parser.update({
    start,
    end: start,
    newText: "}",
  });

  assert.equal(result.stats.mode, "full");

  assertMatchesFull(parser);
});

void test("CRLF, BOM and astral characters keep UTF-16 offsets", () => {
  const text =
    '\uFEFFgraph "G" {\r\n  a: service "😀 A"\r\n  b: service "B"\r\n}\r\n';

  const parser = new IncrementalParser(text, PATH);
  const result = parser.update(changeOf(text, '"😀 A"', '"😀 A+"'));

  assert.equal(result.stats.mode, "incremental");

  assertMatchesFull(parser);
});

void test("setText computes a minimal change and rejects invalid ranges", () => {
  const text = readExample("order-system.draw");
  const parser = new IncrementalParser(text, PATH);
  const next = text.replace('"Order API"', '"Orders API"');
  const result = parser.setText(next);

  assert.equal(result.stats.mode, "incremental");

  assertMatchesFull(parser);

  assert.throws(
    () => parser.update({ start: 10, end: 2, newText: "x" }),
    RangeError,
  );

  assert.throws(
    () => parser.update({ start: 0, end: parser.text.length + 1, newText: "" }),
    RangeError,
  );

  assertMatchesFull(parser);
});

void test("empty and comment-only documents can grow into graphs", () => {
  for (const text of ["", "// empty\n", "\n\n"] as const) {
    const parser = new IncrementalParser(text, PATH);

    const result = parser.update({
      start: text.length,
      end: text.length,
      newText: 'graph "G" {\n  a: service "A"\n}\n',
    });

    assert.equal(result.stats.mode, "full");

    assertMatchesFull(parser);
  }
});

function fuzz(seed: number, base: string, steps: number) {
  const snippets = [
    "x",
    '  a: service "A"\n',
    "// note\n",
    "\n",
    ";",
    '"s"',
    "{",
    "}",
    " -> ",
    "@meta",
    ": ",
    "with critical",
    "[1, 2]",
    "/* comment */",
    '  "',
    "\r\n",
  ];

  let state = seed >>> 0;

  const random = () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;

    return state / 2 ** 32;
  };

  const parser = new IncrementalParser(base, PATH);
  let text = base;
  const modes = { incremental: 0, full: 0 };

  for (let index = 0; index < steps; index += 1) {
    const start = Math.floor(random() * (text.length + 1));
    const end = Math.min(text.length, start + Math.floor(random() * 8));
    const snippet = snippets[Math.floor(random() * snippets.length)] ?? "";
    const cut = Math.floor(random() * (snippet.length + 1));

    const change = {
      start,
      end,
      newText: random() < 0.4 ? snippet : snippet.slice(0, cut),
    };

    const result = parser.update(change);

    text = parser.text;

    modes[result.stats.mode] += 1;

    assertMatchesFull(parser);
  }

  assert.ok(modes.incremental > 0, "expected at least one incremental parse");

  assert.ok(modes.full > 0, "expected at least one full fallback");
}

void test("deterministic fuzz edits are equivalent to full parsing", () => {
  for (const [index, name] of [
    "architecture.draw",
    "order-system.draw",
    "benchmark/03-nested.draw",
    "benchmark/04-relations.draw",
  ].entries()) {
    fuzz(0x9e37_79b9 + index, readExample(name), 120);
  }
});
