import assert from "node:assert/strict";
import test from "node:test";
import { DIAGNOSTIC_CODES } from "@drawdown/core";
import {
  loadExtensions,
  type ExtensionHost,
  type ExtensionLoadOptions,
} from "@drawdown/extensions";

const PACK = "acme/icons/pack.json";

function memoryHost(files: Readonly<Record<string, unknown>>) {
  return {
    resolve(specifier) {
      const packageJson = files[`${specifier}/package.json`];

      if (packageJson === undefined) return undefined;

      return { root: specifier, packageJson };
    },
    readJson(root, relativePath) {
      const value = files[`${root}/${relativePath.replace(/^\.\//, "")}`];

      if (value === undefined) throw new Error(`missing ${relativePath}`);

      return value;
    },
  } satisfies ExtensionHost;
}

function manifest(
  id: string,
  iconPacks = [{ name: "acme", path: "./icons/pack.json" }],
) {
  return {
    apiVersion: "0.1",
    id,
    provides: { iconPacks },
  };
}

function iconsPack(overrides: Record<string, unknown> = {}) {
  return {
    prefix: "acme",
    width: 16,
    height: 16,
    icons: {
      box: { body: '<rect width="16" height="16" fill="currentColor"/>' },
    },
    ...overrides,
  };
}

function load(
  files: Readonly<Record<string, unknown>>,
  specifiers: readonly string[] = ["acme"],
  options?: ExtensionLoadOptions,
) {
  return loadExtensions(memoryHost(files), specifiers, options);
}

void test("an extension contributes an icon pack", () => {
  const result = load({
    "acme/package.json": { drawdown: manifest("acme.icons") },
    [PACK]: iconsPack(),
  });

  assert.deepEqual(result.diagnostics, []);

  assert.equal(result.iconPacks.length, 1);

  assert.equal(result.iconPacks[0]?.name, "acme");

  assert.deepEqual(result.loaded[0]?.iconPacks, ["acme"]);
});

void test("an invalid icon pack fails the extension transaction", () => {
  const result = load({
    "acme/package.json": { drawdown: manifest("acme.icons") },
    [PACK]: { prefix: "acme" },
  });

  assert.equal(result.loaded.length, 0);

  assert.deepEqual(result.iconPacks, []);

  assert.ok(
    result.diagnostics.some(
      (diagnostic) => diagnostic.code === DIAGNOSTIC_CODES.extensionInvalid,
    ),
  );
});

void test("an icon pack path may not escape its package", () => {
  const result = load({
    "acme/package.json": {
      drawdown: manifest("acme.icons", [
        { name: "acme", path: "../pack.json" },
      ]),
    },
  });

  assert.equal(result.loaded.length, 0);

  assert.deepEqual(result.iconPacks, []);
});

void test("duplicate icon pack names are a conflict", () => {
  const result = load(
    {
      "acme/package.json": { drawdown: manifest("acme.one") },
      "acme2/package.json": { drawdown: manifest("acme.two") },
      [PACK]: iconsPack(),
      "acme2/icons/pack.json": iconsPack(),
    },
    ["acme", "acme2"],
  );

  assert.equal(result.iconPacks.length, 1);

  assert.equal(result.loaded.length, 1);

  assert.ok(
    result.diagnostics.some(
      (diagnostic) => diagnostic.code === DIAGNOSTIC_CODES.extensionConflict,
    ),
  );
});
