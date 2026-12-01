import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
      types: { id: string; capabilities: string[] }[];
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
