import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

function withTemp(files: Readonly<Record<string, string>>) {
  const directory = mkdtempSync(join(tmpdir(), "drawdown-icons-"));

  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(directory, name), content, "utf8");
  }

  return {
    directory,
    path(name: string) {
      return join(directory, name);
    },
    cleanup() {
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

const PACK = JSON.stringify({
  prefix: "test",
  width: 16,
  height: 16,
  icons: {
    server: {
      body: '<rect x="0" y="0" width="16" height="16" fill="currentColor"/>',
    },
  },
});

void test("build loads an icon pack from a file", () => {
  const temp = withTemp({
    "pack.json": PACK,
    "icons.draw":
      'graph "Icons" {\n  api: service "API" { icon: "test:server" }\n}\n',
  });

  try {
    const result = run([
      "build",
      temp.path("icons.draw"),
      "--icon-pack",
      `test=${temp.path("pack.json")}`,
    ]);

    assert.equal(result.code, 0, result.err);

    assert.match(result.out, /<g data-semantic-id="api"/);

    assert.match(result.out, /<rect /);
  } finally {
    temp.cleanup();
  }
});

void test("an unknown icon warns on stderr and still renders", () => {
  const temp = withTemp({
    "icons.draw":
      'graph "Icons" {\n  api: service "API" { icon: "missing:icon" }\n}\n',
  });

  try {
    const result = run(["build", temp.path("icons.draw")]);

    assert.equal(result.code, 0);

    assert.match(result.err, /W_ICON_UNKNOWN/);

    assert.match(result.out, /<svg /);
  } finally {
    temp.cleanup();
  }
});

void test("a malformed --icon-pack is rejected", () => {
  const temp = withTemp({
    "icons.draw": 'graph "Icons" {\n  api: service "API"\n}\n',
  });

  try {
    const badSpec = run([
      "build",
      temp.path("icons.draw"),
      "--icon-pack",
      "no-equals-sign",
    ]);

    assert.equal(badSpec.code, 1);

    assert.match(badSpec.err, /--icon-pack expects/);

    const badPack = run([
      "build",
      temp.path("icons.draw"),
      "--icon-pack",
      `test=${temp.path("missing.json")}`,
    ]);

    assert.equal(badPack.code, 1);

    assert.match(badPack.err, /cannot read icon pack/);
  } finally {
    temp.cleanup();
  }
});

void test("the plugin extension provides the icons theme", () => {
  const temp = withTemp({
    "icons.draw":
      'graph "Icons" {\n  api: service "API"\n  db: database "DB"\n  api -> db\n}\n',
  });

  try {
    const result = run([
      "build",
      temp.path("icons.draw"),
      "--extension",
      "@drawdown/plugin-icons",
      "--theme",
      "icons",
    ]);

    assert.equal(result.code, 0, result.err);

    assert.match(result.out, /drawdown-icon|data-semantic-id="api"/);

    assert.match(result.out, /<circle|currentColor/);
  } finally {
    temp.cleanup();
  }
});

void test("--no-external-images warns and draws a placeholder", () => {
  const temp = withTemp({
    "icons.draw":
      'graph "Icons" {\n  shot: node "Shot" { image: "https://example.com/a.png" }\n}\n',
  });

  try {
    const result = run([
      "build",
      temp.path("icons.draw"),
      "--no-external-images",
    ]);

    assert.equal(result.code, 0);

    assert.match(result.err, /W_IMAGE_INVALID/);

    assert.match(result.out, /stroke-dasharray="4 3"/);
  } finally {
    temp.cleanup();
  }
});
