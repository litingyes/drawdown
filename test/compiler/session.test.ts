import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CompilerSession, compileText } from "@drawdown/compiler";

const PATH = "session.draw";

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

void test("a comment edit reuses the whole semantic result", () => {
  const text = readExample("architecture.draw");

  const { result } = update(
    text,
    "// Platform architecture:",
    "// Platform layout:",
  );

  assert.equal(result.stats.mode, "cached");

  assert.equal(result.stats.patchedStatements, 0);

  assert.ok(result.stats.reusedStatements > 0);
});

void test("a graph name edit is syntax-only", () => {
  const text = readExample("order-system.draw");
  const { result } = update(text, '"Order System"', '"Orders"');

  assert.equal(result.stats.mode, "cached");
});

void test("a label edit patches only the affected declarations", () => {
  const text = readExample("architecture.draw");
  const { result } = update(text, '"Mobile App"', '"Mobile"');

  assert.equal(result.stats.mode, "patched");

  assert.ok(result.stats.patchedStatements > 0);

  assert.ok(result.stats.reusedStatements > result.stats.patchedStatements);
});

void test("a type change with a new validation warning matches a full compile", () => {
  const text = readExample("architecture.draw");
  const { session, result } = update(text, 'service "Orders"', 'note "Orders"');

  assert.equal(result.stats.mode, "patched");

  assertSameAsFull(session);
});

void test("node and relationship properties are patched in place", () => {
  const text = readExample("architecture.draw");
  const first = update(text, "timeout: 30", "timeout: 60");

  assert.equal(first.result.stats.mode, "patched");

  const second = update(
    readExample("benchmark/04-relations.draw"),
    '"read"',
    '"reads"',
  );

  assert.equal(second.result.stats.mode, "patched");
});

void test("property schema diagnostics stay equal to a full compile", () => {
  const { result } = update(
    readExample("order-system.draw"),
    "memory: 1024",
    'memory: "a lot"',
  );

  assert.equal(result.stats.mode, "patched");

  assert.equal(result.state.status, "valid");

  assert.deepEqual(
    result.state.diagnostics.map((diagnostic) => diagnostic.code),
    ["W_PROPERTY_INVALID"],
  );
});

void test("annotations are rebuilt when metadata changes", () => {
  const text = [
    'graph "G" {',
    '  api: service "API" @deprecated("use v2")',
    '  db: database "DB"',
    '  flow = api -> db: "read"',
    "}",
    "",
  ].join("\n");

  const added = update(text, "@deprecated", "@internal");

  assert.equal(added.result.stats.mode, "patched");

  const edge = update(
    text,
    'flow = api -> db: "read"',
    'flow = api -> db: "read" @note("x")',
  );

  assert.equal(edge.result.stats.mode, "assembled");
});

void test("metadata on an edge patches when the statement is not replaced", () => {
  const text = readExample("architecture.draw");
  const start = text.indexOf('core.orders -> data.events: "created"');
  const blink = 'core.orders -> data.events: "created"';
  const session = new CompilerSession(text, { path: PATH });

  const result = session.update({
    start: start + blink.length,
    end: start + blink.length,
    newText: ' @note("y")',
  });

  assert.equal(result.stats.mode, "patched");

  assertSameAsFull(session);
});

void test("removing the last metadata removes the annotations array", () => {
  const text = 'graph "G" {\n  api: service "API" @deprecated("x")\n}\n';
  const metadata = ' @deprecated("x")';
  const start = text.indexOf(metadata);
  const session = new CompilerSession(text, { path: PATH });

  const result = session.update({
    start,
    end: start + metadata.length,
    newText: "",
  });

  assert.equal(result.stats.mode, "patched");

  const full = assertSameAsFull(session);

  assert.equal(full.state.status, "valid");
});

void test("group labels and child labels patch without touching structure", () => {
  const text = readExample("order-system.draw");
  const first = update(text, '"Backend"', '"Services"');

  assert.equal(first.result.stats.mode, "patched");

  const second = update(text, '"Order API"', '"Orders API"');

  assert.equal(second.result.stats.mode, "patched");
});

void test("structural edits assemble locally and match a full compile", () => {
  const text = readExample("architecture.draw");

  for (const [blink, replacement] of [
    ['  mobile: application "Mobile App"\n', ""],
    ["mobile: application", "client: application"],
    ["  mobile -> edge.api", "  mobile -> core.identity"],
    ["data.events -- data.cache", "data.events -> data.cache"],
  ] as const) {
    const { result } = update(text, blink, replacement);

    assert.equal(result.stats.mode, "assembled");

    assert.ok(result.stats.reusedStatements > 0);
  }
});

void test("unsupported structural changes fall back to a full resolve", () => {
  const text = readExample("architecture.draw");

  for (const [blink, replacement] of [
    ["direction: right", "direction: left"],
    [
      '  mobile: application "Mobile App"\n',
      '  mobile: application "Mobile App"\n  mobile: service "Again"\n',
    ],
    [
      '  mobile: application "Mobile App"\n',
      '  mobile: application "Mobile App"\n  client: application "Client" {\n    id: "mobile"\n  }\n',
    ],
    ["  mobile -> edge.api", "  mobile -> nope.api"],
  ] as const) {
    const { result } = update(text, blink, replacement);

    assert.equal(result.stats.mode, "full");
  }
});

void test("unknown types and traits fall back and stay exact", () => {
  const text = 'graph {\n  api: service "API" with critical\n}\n';

  assert.equal(
    update(text, 'service "API"', 'gadget "API"').result.stats.mode,
    "full",
  );

  assert.equal(
    update(text, "with critical", "with unknown-trait").result.stats.mode,
    "full",
  );

  assert.equal(
    update(text, 'service "API"', 'gadget "API"', { strict: true }).result.stats
      .mode,
    "full",
  );
});

void test("replacing a whole statement skips patching but assembles", () => {
  const text = readExample("benchmark/04-relations.draw");

  const { result } = update(
    text,
    'read = api -> db: "read"',
    'read = api -> db: "reads"',
  );

  assert.equal(result.stats.mode, "assembled");
});

void test("a whole-file line ending replacement falls back", () => {
  const text = readExample("order-system.draw");
  const session = new CompilerSession(text, { path: PATH });

  const result = session.update({
    start: 0,
    end: text.length,
    newText: text.replaceAll("\n", "\r\n"),
  });

  assert.equal(result.stats.mode, "full");

  assertSameAsFull(session);
});

void test("draft, incomplete and duplicate documents still cache", () => {
  for (const text of [
    'graph {\n  a: gadget "A"\n  a -> b\n}\n',
    "graph {\n  a -> b.c\n}\n",
    'graph {\n  api: service "A"\n  api: service "B"\n}\n',
  ] as const) {
    const session = new CompilerSession(text, { path: PATH });
    const before = session.result.state.status;

    const result = session.update({
      start: 0,
      end: 0,
      newText: "// head\n",
    });

    assert.equal(result.stats.mode, "cached");

    const after = assertSameAsFull(session);

    assert.equal(after.state.status, before);
  }
});

void test("a syntax-error document falls back instead of caching recovery spans", () => {
  const text = 'graph {\n  a ->\n  b: service "B"\n}\n';
  const session = new CompilerSession(text, { path: PATH });

  const result = session.update({
    start: 0,
    end: 0,
    newText: "// head\n",
  });

  assert.equal(result.stats.mode, "full");

  assertSameAsFull(session);
});

void test("setText reports a minimal edit and rejects invalid ranges", () => {
  const text = readExample("order-system.draw");
  const session = new CompilerSession(text, { path: PATH });
  const result = session.setText(text.replace('"Order API"', '"Orders API"'));

  assert.equal(result.stats.mode, "patched");

  assertSameAsFull(session);

  const same = session.setText(session.text);

  assert.equal(same.stats.mode, "cached");

  assert.throws(
    () => session.update({ start: 4, end: 1, newText: "x" }),
    RangeError,
  );

  assertSameAsFull(session);
});

void test("empty documents can grow into graphs", () => {
  for (const text of ["", "// empty\n"] as const) {
    const session = new CompilerSession(text, { path: PATH });

    const result = session.update({
      start: text.length,
      end: text.length,
      newText: 'graph "G" {\n  a: service "A"\n}\n',
    });

    assert.equal(result.stats.mode, "full");

    assertSameAsFull(session);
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
    "\r\n",
  ];

  let state = seed >>> 0;

  const random = () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;

    return state / 2 ** 32;
  };

  const session = new CompilerSession(base, { path: PATH });
  let text = base;
  const modes = { cached: 0, patched: 0, assembled: 0, full: 0 };

  for (let index = 0; index < steps; index += 1) {
    const start = Math.floor(random() * (text.length + 1));
    const end = Math.min(text.length, start + Math.floor(random() * 6));
    const snippet = snippets[Math.floor(random() * snippets.length)] ?? "";
    const cut = Math.floor(random() * (snippet.length + 1));

    const result = session.update({
      start,
      end,
      newText: random() < 0.4 ? snippet : snippet.slice(0, cut),
    });

    text = session.text;

    modes[result.stats.mode] += 1;

    assertSameAsFull(session);
  }

  assert.ok(modes.full > 0);
}

void test("deterministic fuzz edits equal a full compile", () => {
  for (const [index, name] of [
    "architecture.draw",
    "order-system.draw",
    "benchmark/03-nested.draw",
    "benchmark/04-relations.draw",
  ].entries()) {
    fuzz(0x51ed_270b + index, readExample(name), 100);
  }
});

void test("deterministic value edits exercise the patched mode", () => {
  const quotes = /"[^"\n]*"/g;
  let seed = 0x1234_5678;

  const random = () => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;

    return seed / 2 ** 32;
  };

  const modes = { cached: 0, patched: 0, assembled: 0, full: 0 };

  for (const name of [
    "architecture.draw",
    "order-system.draw",
    "benchmark/02-complex-node.draw",
  ]) {
    const text = readExample(name);
    const session = new CompilerSession(text, { path: PATH });
    const matches = [...text.matchAll(quotes)];

    for (let index = 0; index < 80; index += 1) {
      const match = matches[Math.floor(random() * matches.length)];

      assert.ok(match);

      assert.ok(match.index !== undefined);

      const start =
        match.index + 1 + Math.floor(random() * (match[0].length - 2));

      const result = session.update({
        start,
        end: start + 1,
        newText: "Z",
      });

      modes[result.stats.mode] += 1;

      assertSameAsFull(session);
    }
  }

  assert.ok(modes.patched > 0);

  assert.ok(modes.cached + modes.full > 0);
});

void test("property blocks and group metadata patch in place", () => {
  const properties = [
    'graph "G" {',
    '  api: service "API" {',
    "    weight: 1",
    "  }",
    "}",
    "",
  ].join("\n");

  const changed = update(properties, "weight: 1", "weight: 2");

  assert.equal(changed.result.stats.mode, "patched");

  const group = [
    'graph "G" {',
    '  backend: group "Backend" {',
    '    api: service "API"',
    "  }",
    "}",
    "",
  ].join("\n");

  const withoutMetadata = update(group, '"Backend"', '"Backend" @note("g")');

  assert.equal(withoutMetadata.result.stats.mode, "patched");

  const full = assertSameAsFull(withoutMetadata.session);

  assert.equal(full.state.status, "valid");
});

void test("named-edge annotations and label removal patch in place", () => {
  const text = [
    'graph "G" {',
    '  api: service "API"',
    '  db: database "DB"',
    '  flow = api -> db: "read"',
    "}",
    "",
  ].join("\n");

  const edge = update(
    text,
    'flow = api -> db: "read"',
    'flow = api -> db: "read" @note("x")',
  );

  assert.equal(edge.result.stats.mode, "assembled");

  const annotated = [
    'graph "G" {',
    '  api: service "API"',
    '  db: database "DB"',
    '  flow = api -> db: "read" @note("x")',
    "}",
    "",
  ].join("\n");

  const label = update(annotated, '"read"', '"reads"');

  assert.equal(label.result.stats.mode, "patched");

  const removed = update(annotated, ': "read"', "");

  assert.equal(removed.result.stats.mode, "patched");
});

void test("insertions at a reference end do not extend the reference span", () => {
  const text = [
    'graph "G" {',
    '  a: service "A"',
    '  b: service "B"',
    "  a -> b",
    "}",
    "",
  ].join("\n");

  const session = new CompilerSession(text, { path: PATH });
  const start = text.indexOf("a -> b") + "a -> b".length;

  const result = session.update({
    start,
    end: start,
    newText: ': "call"',
  });

  assert.equal(result.stats.mode, "patched");

  assertSameAsFull(session);
});

void test("a theme edit recompiles the theme spec", () => {
  const text = [
    'graph "G" {',
    '  theme "Paper" {',
    '    background: "#fffdf7"',
    "  }",
    '  a: service "A"',
    "}",
    "",
  ].join("\n");

  const { result, session } = update(text, "#fffdf7", "#eeeeee");

  assert.equal(session.result.themes[0]?.background, "#eeeeee");

  assert.ok(
    result.stats.mode === "assembled" || result.stats.mode === "full",
    result.stats.mode,
  );
});
