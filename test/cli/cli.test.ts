import test from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "@drawdown/cli";

function run(argv: string[]) {
  let out = "";
  let err = "";

  const code = main(argv, {
    out: (text) => {
      out += text;
    },
    err: (text) => {
      err += text;
    },
  });

  return { code, out, err };
}

function example(relative: string) {
  return fileURLToPath(new URL(`../../examples/${relative}`, import.meta.url));
}

void test("--version prints the version", () => {
  const result = run(["--version"]);

  assert.equal(result.code, 0);

  assert.match(result.out, /\d+\.\d+\.\d+/);
});

void test("schema prints a machine-readable manifest", () => {
  const result = run(["schema"]);

  assert.equal(result.code, 0);

  const manifest = JSON.parse(result.out) as {
    name: string;
    vocabularies: {
      prefix: string;
      types: {
        id: string;
        capabilities: string[];
        schema?: { properties?: Record<string, { type?: string }> };
      }[];
    }[];
  };

  assert.equal(manifest.name, "drawdown");

  assert.deepEqual(
    manifest.vocabularies.map((vocabulary) => vocabulary.prefix),
    ["core", "graph"],
  );

  const graph = manifest.vocabularies[1]!;
  const service = graph.types.find((type) => type.id === "graph:service");

  assert.ok(service?.capabilities.includes("connectable"));

  assert.ok(service?.capabilities.includes("labelable"));

  assert.equal(service?.schema?.properties?.["memory"]?.type, "integer");

  const node = graph.types.find((type) => type.id === "graph:node");

  assert.equal(node?.schema?.properties?.["tags"]?.type, "array");
});

void test("ir prints the typed document", () => {
  const result = run(["ir", example("benchmark/01-simple.draw")]);

  assert.equal(result.code, 0);

  const document = JSON.parse(result.out) as {
    models: { main: { elements: Record<string, unknown> } };
  };

  assert.ok(document.models.main.elements["A"]);
});

void test("check reports valid and incomplete documents", () => {
  const valid = run(["check", example("order-system.draw")]);

  assert.equal(valid.code, 0);

  assert.match(valid.out, /valid/);

  const incomplete = run(["check", example("benchmark/05-incomplete.draw")]);

  assert.equal(incomplete.code, 1);

  assert.match(incomplete.err, /E_UNCLOSED_BLOCK/);
});

void test("check reports property schema violations by mode", () => {
  const directory = mkdtempSync(join(tmpdir(), "drawdown-typed-"));

  try {
    const input = join(directory, "typed.draw");

    writeFileSync(
      input,
      'graph "Typed" {\n  api: service "API" {\n    memory: "lots"\n  }\n}\n',
      "utf8",
    );

    const draft = run(["check", input]);

    assert.equal(draft.code, 0);

    assert.match(draft.out, /valid/);

    assert.match(draft.err, /W_PROPERTY_INVALID/);

    assert.match(draft.err, /must be of type integer/);

    const strict = run(["check", input, "--strict"]);

    assert.equal(strict.code, 1);

    assert.match(strict.out, /invalid/);

    assert.match(strict.err, /W_PROPERTY_INVALID/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

void test("build writes an SVG file", () => {
  const directory = mkdtempSync(join(tmpdir(), "drawdown-"));

  try {
    const output = join(directory, "order.svg");

    const result = run([
      "build",
      example("order-system.draw"),
      "--out",
      output,
    ]);

    assert.equal(result.code, 0);

    const svg = readFileSync(output, "utf8");

    assert.match(svg, /^<svg /);

    assert.match(svg, /data-semantic-id="customer"/);

    assert.equal(
      svg,
      readFileSync(example("expected/order-system.svg"), "utf8"),
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

void test("build falls back to the file name for an unnamed graph", () => {
  const directory = mkdtempSync(join(tmpdir(), "drawdown-"));

  try {
    const output = join(directory, "simple.svg");

    const result = run([
      "build",
      example("benchmark/01-simple.draw"),
      "--out",
      output,
    ]);

    assert.equal(result.code, 0);

    const svg = readFileSync(output, "utf8");

    assert.match(svg, /<title>01-simple\.draw<\/title>/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

void test("fmt --check accepts canonical files and rejects raw ones", () => {
  const directory = mkdtempSync(join(tmpdir(), "drawdown-"));

  try {
    const raw = join(directory, "raw.draw");

    writeFileSync(raw, "graph{a->b}\n", "utf8");

    const rejected = run(["fmt", "--check", raw]);

    assert.equal(rejected.code, 1);

    const formatted = run(["fmt", raw]);

    assert.equal(formatted.code, 0);

    writeFileSync(raw, formatted.out, "utf8");

    const accepted = run(["fmt", "--check", raw]);

    assert.equal(accepted.code, 0);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

void test("unknown commands and missing input fail with usage errors", () => {
  assert.equal(run(["frobnicate"]).code, 2);

  assert.equal(run(["build"]).code, 2);

  assert.equal(run([]).code, 2);
});

void test("apply projects operations, writes in place and reports conflicts", () => {
  const directory = mkdtempSync(join(tmpdir(), "drawdown-apply-"));

  try {
    const input = join(directory, "document.draw");
    const operations = join(directory, "ops.json");
    const source = 'graph {\n  a: service "A"\n}\n';

    writeFileSync(input, source, "utf8");

    writeFileSync(
      operations,
      JSON.stringify([{ op: "updateElement", id: "a", patch: { name: "A2" } }]),
      "utf8",
    );

    const printed = run(["apply", input, "--ops", operations]);

    assert.equal(printed.code, 0);

    assert.match(printed.out, /a: service "A2"/);

    assert.equal(readFileSync(input, "utf8"), source);

    const written = run(["apply", input, "--ops", operations, "--write"]);

    assert.equal(written.code, 0);

    assert.match(readFileSync(input, "utf8"), /a: service "A2"/);

    assert.equal(run(["check", input]).code, 0);

    const json = run(["apply", input, "--ops", operations, "--json"]);

    const payload = JSON.parse(json.out) as {
      status: string;
      edits: unknown[];
    };

    assert.equal(json.code, 0);

    assert.equal(payload.status, "applied");

    assert.ok(Array.isArray(payload.edits));

    const conflict = run([
      "apply",
      input,
      "--ops",
      operations,
      "--base-revision",
      "stale",
    ]);

    assert.equal(conflict.code, 1);

    assert.match(conflict.err, /E_REVISION_CONFLICT/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

void test("apply accepts inline operations and rejects malformed input", () => {
  const directory = mkdtempSync(join(tmpdir(), "drawdown-apply-"));

  try {
    const input = join(directory, "document.draw");
    const invalid = join(directory, "invalid.json");

    writeFileSync(input, "graph {\n}\n", "utf8");

    writeFileSync(invalid, "not json", "utf8");

    const inline = run([
      "apply",
      input,
      "--ops",
      JSON.stringify([{ op: "addElement", element: { id: "c", name: "C" } }]),
    ]);

    assert.equal(inline.code, 0);

    assert.match(inline.out, /c: "C"/);

    assert.equal(run(["apply", input]).code, 2);

    assert.equal(run(["apply", input, "--ops", invalid]).code, 2);

    assert.equal(
      run(["apply", input, "--ops", join(directory, "missing.json")]).code,
      2,
    );

    assert.equal(
      run(["apply", input, "--ops", JSON.stringify([{ op: "frobnicate" }])])
        .code,
      2,
    );

    assert.equal(
      run([
        "apply",
        input,
        "--ops",
        JSON.stringify([
          { op: "transaction", operations: [{ op: "frobnicate" }] },
        ]),
      ]).code,
      2,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

void test("apply projects moves and annotations", () => {
  const directory = mkdtempSync(join(tmpdir(), "drawdown-move-"));

  try {
    const input = join(directory, "document.draw");

    const source =
      'graph {\n  a: service "A"\n  g: group "G" {\n  }\n  a -> g\n}\n';

    writeFileSync(input, source, "utf8");

    const operations = JSON.stringify([
      { op: "moveElement", id: "a", parentId: "g" },
      {
        op: "annotate",
        annotation: { text: "inner", motivation: "note", targetIds: ["a"] },
      },
    ]);

    const applied = run(["apply", input, "--ops", operations, "--write"]);

    assert.equal(applied.code, 0);

    const text = readFileSync(input, "utf8");

    assert.match(
      text,
      /g: group "G" \{\n {4}a: service "A" @note\("inner"\) \{/,
    );

    assert.match(text, /g\.a -> g/);

    assert.equal(run(["check", input]).code, 0);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

void test("build renders a named view", () => {
  const directory = mkdtempSync(join(tmpdir(), "drawdown-view-"));

  try {
    const input = join(directory, "views.draw");
    const output = join(directory, "views.svg");

    writeFileSync(
      input,
      [
        'graph "CLI" {',
        '  view "Services" {',
        "    include: [{ type: service }]",
        "  }",
        '  view "All" {',
        "    direction: right",
        "  }",
        '  a: service "A"',
        '  b: database "B"',
        "  a -> b",
        "}",
        "",
      ].join("\n"),
      "utf8",
    );

    const selected = run([
      "build",
      input,
      "--view",
      "Services",
      "--out",
      output,
    ]);

    assert.equal(selected.code, 0);

    const svg = readFileSync(output, "utf8");

    assert.match(svg, /data-semantic-id="a"/);

    assert.doesNotMatch(svg, /data-semantic-id="b"/);

    const all = run(["build", input, "--view", "All", "--out", output]);

    assert.equal(all.code, 0);

    const allSvg = readFileSync(output, "utf8");

    assert.match(allSvg, /data-semantic-id="b"/);

    const missing = run(["build", input, "--view", "Missing", "--out", output]);

    assert.equal(missing.code, 1);

    assert.match(missing.err, /view `Missing` is not declared/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

void test("check reports invalid view selectors by mode", () => {
  const directory = mkdtempSync(join(tmpdir(), "drawdown-view-check-"));

  try {
    const input = join(directory, "views.draw");

    writeFileSync(
      input,
      [
        'graph "CLI" {',
        '  view "Broken" {',
        "    include: [{ type: 1 }]",
        "  }",
        '  a: service "A"',
        "}",
        "",
      ].join("\n"),
      "utf8",
    );

    const draft = run(["check", input]);

    assert.equal(draft.code, 0);

    assert.match(draft.out, /valid/);

    assert.match(draft.err, /W_VIEW_INVALID/);

    const strict = run(["check", input, "--strict"]);

    assert.equal(strict.code, 1);

    assert.match(strict.out, /invalid/);

    assert.match(strict.err, /W_VIEW_INVALID/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

void test("build renders declared and built-in themes", () => {
  const directory = mkdtempSync(join(tmpdir(), "drawdown-theme-"));

  try {
    const input = join(directory, "themes.draw");
    const output = join(directory, "themes.svg");
    const missingOutput = join(directory, "missing.svg");

    writeFileSync(
      input,
      [
        'graph "CLI" {',
        '  theme "Paper" {',
        '    background: "#fffdf7"',
        '    types: { service: { fill: "#112233" } }',
        "  }",
        '  theme "Night" {',
        '    extends: "Paper"',
        '    background: "#0f172a"',
        "  }",
        '  a: service "A"',
        "}",
        "",
      ].join("\n"),
      "utf8",
    );

    const auto = run(["build", input, "--out", output]);

    assert.equal(auto.code, 0);

    const paper = readFileSync(output, "utf8");

    assert.match(paper, /#fffdf7/);

    assert.match(paper, /#112233/);

    const night = run(["build", input, "--theme", "Night", "--out", output]);

    assert.equal(night.code, 0);

    assert.match(readFileSync(output, "utf8"), /#0f172a/);

    const byId = run(["build", input, "--theme", "theme-2", "--out", output]);

    assert.equal(byId.code, 0);

    assert.match(readFileSync(output, "utf8"), /#0f172a/);

    const blueprint = run([
      "build",
      input,
      "--theme",
      "blueprint",
      "--out",
      output,
    ]);

    assert.equal(blueprint.code, 0);

    assert.match(readFileSync(output, "utf8"), /#f8fafc/);

    const missing = run([
      "build",
      input,
      "--theme",
      "Missing",
      "--out",
      missingOutput,
    ]);

    assert.equal(missing.code, 1);

    assert.match(missing.err, /theme `Missing` is not declared/);

    assert.match(missing.err, /declared themes: Paper, Night/);

    assert.equal(existsSync(missingOutput), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

void test("check reports theme diagnostics by mode", () => {
  const directory = mkdtempSync(join(tmpdir(), "drawdown-theme-check-"));

  try {
    const input = join(directory, "themes.draw");

    writeFileSync(
      input,
      [
        'graph "CLI" {',
        '  theme "Bad" {',
        "    background: 3",
        "  }",
        '  a: service "A"',
        "}",
        "",
      ].join("\n"),
      "utf8",
    );

    const draft = run(["check", input]);

    assert.equal(draft.code, 0);

    assert.match(draft.out, /valid/);

    assert.match(draft.err, /W_THEME_INVALID/);

    const strict = run(["check", input, "--strict"]);

    assert.equal(strict.code, 1);

    assert.match(strict.out, /invalid/);

    assert.match(strict.err, /W_THEME_INVALID/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

void test("help documents the theme flag", () => {
  const result = run(["help"]);

  assert.equal(result.code, 0);

  assert.match(result.out, /--theme <name>/);
});
