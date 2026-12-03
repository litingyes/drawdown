import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compileText } from "@drawdown/compiler";
import { layout } from "@drawdown/layout";
import { PipelineSession, present } from "@drawdown/pipeline";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import { isDirection, project, type Direction } from "@drawdown/view";

const registry = createRegistry(builtinVocabularies());
const PATH = "pipeline.draw";

const BASE = [
  'graph "G" {',
  '  a: service "A"',
  '  b: database "B" with critical {',
  "    timeout: 30",
  "  }",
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

function directionOf(result: ReturnType<typeof compileText>) {
  const value = result.views[0]?.options["direction"];

  return isDirection(value) ? value : "down";
}

function expected(text: string, direction?: Direction) {
  const result = compileText(text, { path: PATH });

  if (result.state.status !== "valid") {
    return { view: undefined, layout: undefined };
  }

  const view = project(result.state.document, {
    registry,
    direction: direction ?? directionOf(result),
  });

  return { view, layout: layout(view) };
}

function assertSameChain(session: PipelineSession, direction?: Direction) {
  const expectedResult = expected(session.text, direction);

  assert.deepEqual(session.result.view, expectedResult.view);

  assert.deepEqual(session.result.layout, expectedResult.layout);
}

function update(
  session: PipelineSession,
  blink: string,
  replacement: string,
  direction?: Direction,
) {
  const start = session.text.indexOf(blink);

  assert.ok(start >= 0, `expected to find ${blink}`);

  const result = session.update({
    start,
    end: start + blink.length,
    newText: replacement,
  });

  assertSameChain(session, direction);

  return result;
}

void test("the initial presentation equals a full chain", () => {
  const session = new PipelineSession(BASE, { path: PATH });

  assertSameChain(session);

  assert.equal(session.result.view?.direction, "down");

  assert.ok(session.result.layout);
});

void test("a comment edit reuses the whole presentation", () => {
  const text = readExample("architecture.draw");
  const session = new PipelineSession(text, { path: PATH });

  const result = update(
    session,
    "// Platform architecture:",
    "// Platform layout:",
  );

  assert.equal(result.stats.mode, "cached");

  assert.equal(result.stats.layout, "reused");

  assert.equal(result.stats.rebuiltViewItems, 0);

  assert.equal(result.stats.removedViewItems, 0);
});

void test("a property edit reuses the whole presentation", () => {
  const session = new PipelineSession(BASE, { path: PATH });
  const result = update(session, "timeout: 30", "timeout: 60");

  assert.equal(result.stats.compile.mode, "patched");

  assert.equal(result.stats.mode, "cached");

  assert.equal(result.stats.layout, "reused");
});

void test("a trait edit reprojects without moving geometry", () => {
  const session = new PipelineSession(BASE, { path: PATH });
  const result = update(session, " with critical", "");

  assert.equal(result.stats.mode, "projected");

  assert.equal(result.stats.layout, "reused");

  assert.equal(result.stats.rebuiltViewItems, 1);

  assert.equal(result.stats.removedViewItems, 0);
});

void test("a type edit reprojects without moving geometry", () => {
  const session = new PipelineSession(BASE, { path: PATH });
  const result = update(session, 'database "B"', 'service "B"');

  assert.equal(result.stats.mode, "projected");

  assert.equal(result.stats.layout, "reused");
});

void test("an edge label edit reprojects without moving geometry", () => {
  const session = new PipelineSession(BASE, { path: PATH });
  const result = update(session, '"read"', '"reads"');

  assert.equal(result.stats.mode, "projected");

  assert.equal(result.stats.layout, "reused");
});

void test("renaming a node recomputes the layout", () => {
  const session = new PipelineSession(BASE, { path: PATH });
  const result = update(session, '"A"', '"Alpha"');

  assert.equal(result.stats.mode, "relaid");

  assert.equal(result.stats.layout, "recomputed");

  assert.equal(result.stats.rebuiltViewItems, 1);
});

void test("adding a node recomputes the layout", () => {
  const session = new PipelineSession(BASE, { path: PATH });

  const result = update(
    session,
    '  a: service "A"',
    '  x: service "X"\n  a: service "A"',
  );

  assert.equal(result.stats.mode, "relaid");

  assert.equal(result.stats.layout, "recomputed");
});

void test("a direction change recomputes the layout", () => {
  const session = new PipelineSession(readExample("architecture.draw"), {
    path: PATH,
  });

  const result = update(session, "direction: right", "direction: down");

  assert.equal(result.stats.mode, "relaid");

  assert.equal(session.result.view?.direction, "down");

  assert.equal(session.result.layout?.direction, "down");
});

void test("setText with the same text reuses the presentation", () => {
  const session = new PipelineSession(BASE, { path: PATH });
  const result = session.setText(session.text);

  assert.equal(result.stats.mode, "cached");

  assert.equal(result.stats.layout, "reused");

  assertSameChain(session);
});

void test("an explicit direction overrides the view declaration", () => {
  const session = new PipelineSession(readExample("architecture.draw"), {
    path: PATH,
    direction: "left",
  });

  assertSameChain(session, "left");

  assert.equal(session.result.view?.direction, "left");

  assert.equal(session.result.layout?.direction, "left");

  const result = update(session, '"Mobile App"', '"Mobile"', "left");

  assert.equal(result.stats.mode, "relaid");

  assertSameChain(session, "left");
});

void test("an invalid edit clears the presentation and recovery is full", () => {
  const session = new PipelineSession(BASE, { path: PATH });
  const invalid = session.setText('graph "G" {\n  a: service "A"\n');

  assert.equal(invalid.stats.mode, "invalid");

  assert.equal(invalid.stats.layout, "none");

  assert.equal(session.result.view, undefined);

  assert.equal(session.result.layout, undefined);

  const recovered = session.setText(BASE);

  assert.equal(recovered.stats.mode, "full");

  assertSameChain(session);
});

void test("an invalid range throws and leaves the presentation intact", () => {
  const session = new PipelineSession(BASE, { path: PATH });

  assert.throws(
    () => session.update({ start: 5, end: 2, newText: "x" }),
    RangeError,
  );

  assertSameChain(session);
});

void test("present reports unrenderable documents and resolves directions", () => {
  const invalid = compileText('graph "G" {', { path: PATH });
  const missing = present(invalid, { registry });

  assert.equal(missing.status, "unrenderable");

  const valid = compileText(readExample("architecture.draw"), { path: PATH });
  const rendered = present(valid, { registry });

  assert.equal(rendered.status, "rendered");

  if (rendered.status !== "rendered") throw new Error("unreachable");

  assert.equal(rendered.view.direction, "right");

  assert.deepEqual(rendered.layout, layout(rendered.view));

  const override = present(valid, { registry, direction: "left" });

  assert.equal(override.status, "rendered");

  if (override.status !== "rendered") throw new Error("unreachable");

  assert.equal(override.view.direction, "left");

  assert.equal(override.layout.direction, "left");
});

function valueFuzz(seed: number, base: string, steps: number) {
  const quotes = /"[^"\n]*"/g;
  let state = seed >>> 0;

  const random = () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;

    return state / 2 ** 32;
  };

  const session = new PipelineSession(base, { path: PATH });

  const modes = {
    cached: 0,
    projected: 0,
    relaid: 0,
    full: 0,
    invalid: 0,
  };

  for (let index = 0; index < steps; index += 1) {
    const matches = [...session.text.matchAll(quotes)].filter(
      (match) => match[0].length > 2,
    );

    const match = matches[Math.floor(random() * matches.length)];

    assert.ok(match);

    assert.ok(match.index !== undefined);

    const start =
      match.index + 1 + Math.floor(random() * (match[0].length - 2));

    const result = session.update({
      start,
      end: start + 1,
      newText: random() < 0.5 ? "Z" : " ",
    });

    modes[result.stats.mode] += 1;

    assertSameChain(session);
  }

  return modes;
}

function structuralFuzz(seed: number, base: string, steps: number) {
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
    "\r\n",
  ];

  let state = seed >>> 0;

  const random = () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;

    return state / 2 ** 32;
  };

  const session = new PipelineSession(base, { path: PATH });
  let validText = base;

  const modes = {
    cached: 0,
    projected: 0,
    relaid: 0,
    full: 0,
    invalid: 0,
  };

  for (let index = 0; index < steps; index += 1) {
    const text = session.text;
    const start = Math.floor(random() * (text.length + 1));
    const end = Math.min(text.length, start + Math.floor(random() * 6));
    const snippet = snippets[Math.floor(random() * snippets.length)] ?? "";
    const cut = Math.floor(random() * (snippet.length + 1));

    const result = session.update({
      start,
      end,
      newText: random() < 0.4 ? snippet : snippet.slice(0, cut),
    });

    modes[result.stats.mode] += 1;

    if (result.stats.mode === "invalid") {
      const recovered = session.setText(validText);

      modes[recovered.stats.mode] += 1;
    } else {
      validText = session.text;
    }

    assertSameChain(session);
  }

  return modes;
}

void test("deterministic value edits equal a full presentation", () => {
  let cached = 0;
  let relaid = 0;

  for (const [index, name] of [
    "architecture.draw",
    "order-system.draw",
    "benchmark/02-complex-node.draw",
    "benchmark/04-relations.draw",
  ].entries()) {
    const modes = valueFuzz(0x51ed_270b + index, readExample(name), 40);

    cached += modes.cached;

    relaid += modes.relaid;
  }

  assert.ok(cached > 0);

  assert.ok(relaid > 0);
});

void test("deterministic structural edits equal a full presentation", () => {
  let invalid = 0;
  let full = 0;

  for (const [index, name] of [
    "architecture.draw",
    "order-system.draw",
    "benchmark/03-nested.draw",
    "benchmark/04-relations.draw",
  ].entries()) {
    const modes = structuralFuzz(0x9e37_79b9 + index, readExample(name), 40);

    invalid += modes.invalid;

    full += modes.full;
  }

  assert.ok(invalid > 0);

  assert.ok(full > 0);
});
