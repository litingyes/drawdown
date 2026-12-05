import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { flagValues, main, parseArgs } from "@drawdown/cli";

const fixture = fileURLToPath(
  new URL("../../examples/extensions/aws", import.meta.url),
);

const draw = join(fixture, "aws.draw");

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

function withTempDirectory(runTest: (directory: string) => void) {
  const directory = mkdtempSync(join(tmpdir(), "drawdown-extension-"));

  try {
    runTest(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

void test("build resolves extension types and selects the extension theme", () => {
  withTempDirectory((directory) => {
    const output = join(directory, "aws.svg");

    const result = run([
      "build",
      draw,
      "--extension",
      fixture,
      "--theme",
      "aws-console",
      "--out",
      output,
    ]);

    assert.equal(result.code, 0);

    assert.doesNotMatch(result.err, /W_UNKNOWN_TYPE/);

    const svg = readFileSync(output, "utf8");

    assert.match(svg, /#fef3c7/);

    assert.match(svg, /#e0f2fe/);

    assert.match(svg, /#db2777/);
  });
});

void test("without the extension unknown types warn but still render", () => {
  withTempDirectory((directory) => {
    const output = join(directory, "aws.svg");
    const result = run(["build", draw, "--out", output]);

    assert.equal(result.code, 0);

    assert.match(result.err, /W_UNKNOWN_TYPE/);

    assert.match(result.err, /W_UNKNOWN_TRAIT/);

    assert.ok(existsSync(output));
  });
});

void test("strict check rejects extension types without the extension", () => {
  const without = run(["check", draw, "--strict"]);

  assert.equal(without.code, 1);

  assert.match(without.err, /W_UNKNOWN_TYPE/);

  const withExtension = run([
    "check",
    draw,
    "--strict",
    "--extension",
    fixture,
  ]);

  assert.equal(withExtension.code, 0);

  assert.match(withExtension.out, /valid/);
});

void test("schema includes the extension vocabulary", () => {
  const result = run(["schema", "--extension", fixture]);

  assert.equal(result.code, 0);

  const manifest = JSON.parse(result.out) as {
    vocabularies: {
      prefix: string;
      types: { id: string }[];
    }[];
  };

  const aws = manifest.vocabularies.find(
    (vocabulary) => vocabulary.prefix === "aws",
  );

  assert.ok(aws);

  assert.ok(aws.types.some((type) => type.id === "aws:lambda"));
});

void test("ir resolves the extension type and trait", () => {
  const result = run(["ir", draw, "--extension", fixture]);

  assert.equal(result.code, 0);

  const document = JSON.parse(result.out) as {
    models: {
      main: {
        elements: Record<string, { type: string; traits: string[] }>;
      };
    };
  };

  const api = document.models.main.elements["api"];

  assert.equal(api?.type, "aws:lambda");

  assert.deepEqual(api?.traits, ["aws:managed"]);
});

void test("apply uses the extension registry", () => {
  const result = run([
    "apply",
    draw,
    "--extension",
    fixture,
    "--json",
    "--ops",
    JSON.stringify([
      { op: "updateElement", id: "api", patch: { name: "Orders Handler" } },
    ]),
  ]);

  assert.equal(result.code, 0);

  const payload = JSON.parse(result.out) as {
    status: string;
    text: string;
  };

  assert.equal(payload.status, "applied");

  assert.match(payload.text, /Orders Handler/);
});

void test("a missing extension fails the command", () => {
  const result = run(["check", draw, "--extension", join(fixture, "missing")]);

  assert.equal(result.code, 1);

  assert.match(result.err, /E_EXTENSION_INVALID/);
});

void test("the extension flag is repeatable", () => {
  const args = parseArgs(["--extension", "one", "--extension", "two"]);

  assert.deepEqual(flagValues(args, "--extension"), ["one", "two"]);
});

void test("an incompatible extension warns and the document still compiles", () => {
  withTempDirectory((directory) => {
    const extension = join(directory, "incompatible");
    const input = join(directory, "plain.draw");

    mkdirSync(extension);

    writeFileSync(
      join(extension, "package.json"),
      JSON.stringify({
        drawdown: {
          apiVersion: "9.9",
          id: "tmp.incompatible",
          provides: {},
        },
      }),
      "utf8",
    );

    writeFileSync(input, 'graph "Plain" {\n  a: "A"\n}\n', "utf8");

    const result = run(["check", input, "--extension", extension]);

    assert.equal(result.code, 0);

    assert.match(result.err, /W_EXTENSION_INCOMPATIBLE/);

    assert.match(result.out, /valid/);
  });
});

void test("a document theme with the same name wins over an extension theme", () => {
  withTempDirectory((directory) => {
    const input = join(directory, "collision.draw");
    const output = join(directory, "collision.svg");

    writeFileSync(
      input,
      `graph "Collision" {
  theme "aws-console" {
    types: {
      person: { fill: "#123456" }
    }
  }
  a: person "A"
  b: aws.lambda "Fn"
}
`,
      "utf8",
    );

    const result = run([
      "build",
      input,
      "--extension",
      fixture,
      "--theme",
      "aws-console",
      "--out",
      output,
    ]);

    assert.equal(result.code, 0);

    const svg = readFileSync(output, "utf8");

    assert.match(svg, /#123456/);

    assert.doesNotMatch(svg, /#fef3c7/);
  });
});

void test("an unknown theme lists extension themes", () => {
  const result = run([
    "build",
    draw,
    "--extension",
    fixture,
    "--theme",
    "missing",
  ]);

  assert.equal(result.code, 1);

  assert.match(result.err, /aws-console/);
});
