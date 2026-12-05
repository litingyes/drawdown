import assert from "node:assert/strict";
import test from "node:test";
import { DIAGNOSTIC_CODES } from "@drawdown/core";
import { loadExtensions, type ExtensionHost } from "@drawdown/extensions";
import { resolveTheme } from "@drawdown/theme";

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

function manifest(overrides: Record<string, unknown> = {}) {
  return {
    apiVersion: "0.1",
    id: "acme.aws",
    provides: {
      vocabularies: ["./vocabularies/aws.json"],
      themes: [{ name: "aws-console", path: "./themes/aws.json" }],
    },
    ...overrides,
  };
}

function vocabulary(overrides: Record<string, unknown> = {}) {
  return {
    prefix: "aws",
    types: [{ id: "aws:lambda", extends: "graph:node" }],
    traits: [{ id: "aws:managed" }],
    ...overrides,
  };
}

function baseFiles() {
  return {
    "acme/package.json": { drawdown: manifest() },
    "acme/vocabularies/aws.json": vocabulary(),
    "acme/themes/aws.json": {
      extends: "default",
      types: { "aws:lambda": { fill: "#fef3c7", stroke: "#b45309" } },
      traits: { "aws:managed": { stroke: "#db2777" } },
    },
  };
}

void test("an extension theme styles namespaced types and traits", () => {
  const result = loadExtensions(memoryHost(baseFiles()), ["acme"]);

  assert.deepEqual(result.diagnostics, []);

  const selection = resolveTheme(result.themes, "aws-console");

  assert.equal(selection.status, "resolved");

  if (selection.status !== "resolved") return;

  assert.equal(selection.theme.types["aws:lambda"]?.fill, "#fef3c7");

  assert.equal(selection.theme.traitAccents["aws:managed"]?.stroke, "#db2777");
});

void test("an extension theme can extend another extension theme", () => {
  const result = loadExtensions(
    memoryHost({
      "acme/base/package.json": {
        drawdown: manifest({
          id: "acme.base",
          provides: {
            vocabularies: ["./vocabularies/aws.json"],
            themes: [{ name: "base", path: "./themes/base.json" }],
          },
        }),
      },
      "acme/base/vocabularies/aws.json": vocabulary(),
      "acme/base/themes/base.json": {
        types: { "aws:lambda": { fill: "#111111" } },
      },
      "acme/child/package.json": {
        drawdown: manifest({
          id: "acme.child",
          provides: {
            vocabularies: [],
            themes: [{ name: "child", path: "./themes/child.json" }],
          },
        }),
      },
      "acme/child/themes/child.json": {
        extends: "base",
        types: { "aws:lambda": { stroke: "#222222" } },
      },
    }),
    ["acme/base", "acme/child"],
  );

  assert.deepEqual(result.diagnostics, []);

  const selection = resolveTheme(result.themes, "child");

  assert.equal(selection.status, "resolved");

  if (selection.status !== "resolved") return;

  assert.equal(selection.theme.types["aws:lambda"]?.fill, "#111111");

  assert.equal(selection.theme.types["aws:lambda"]?.stroke, "#222222");
});

void test("duplicate extension theme names are reported and the first wins", () => {
  const result = loadExtensions(
    memoryHost({
      "acme/a/package.json": {
        drawdown: manifest({
          id: "acme.a",
          provides: {
            vocabularies: ["./vocabularies/aws.json"],
            themes: [{ name: "shared", path: "./themes/aws.json" }],
          },
        }),
      },
      "acme/a/vocabularies/aws.json": vocabulary(),
      "acme/a/themes/aws.json": {
        types: { "aws:lambda": { fill: "#111111" } },
      },
      "acme/b/package.json": {
        drawdown: manifest({
          id: "acme.b",
          provides: {
            vocabularies: [],
            themes: [{ name: "shared", path: "./themes/aws.json" }],
          },
        }),
      },
      "acme/b/themes/aws.json": {
        types: { "aws:lambda": { fill: "#222222" } },
      },
    }),
    ["acme/a", "acme/b"],
  );

  assert.ok(
    result.diagnostics.some(
      (diagnostic) => diagnostic.code === DIAGNOSTIC_CODES.duplicateTheme,
    ),
  );

  assert.equal(result.themes.length, 1);

  assert.equal(result.themes[0]?.name, "shared");
});

void test("a built-in theme name is reserved", () => {
  const result = loadExtensions(
    memoryHost({
      "acme/package.json": {
        drawdown: manifest({
          provides: {
            vocabularies: ["./vocabularies/aws.json"],
            themes: [{ name: "default", path: "./themes/aws.json" }],
          },
        }),
      },
      "acme/vocabularies/aws.json": vocabulary(),
      "acme/themes/aws.json": { types: { "aws:lambda": { fill: "#111111" } } },
    }),
    ["acme"],
  );

  assert.ok(
    result.diagnostics.some(
      (diagnostic) => diagnostic.code === DIAGNOSTIC_CODES.duplicateTheme,
    ),
  );

  assert.equal(result.themes.length, 0);
});

void test("an unknown type in a theme warns but keeps the theme", () => {
  const result = loadExtensions(
    memoryHost({
      ...baseFiles(),
      "acme/themes/aws.json": {
        types: { "aws:missing": { fill: "#111111" } },
      },
    }),
    ["acme"],
  );

  assert.ok(
    result.diagnostics.some(
      (diagnostic) => diagnostic.code === DIAGNOSTIC_CODES.unknownType,
    ),
  );

  assert.equal(result.themes.length, 1);
});

void test("an invalid theme value warns and does not break the theme", () => {
  const result = loadExtensions(
    memoryHost({
      ...baseFiles(),
      "acme/themes/aws.json": {
        types: { "aws:lambda": { fill: 42 } },
      },
    }),
    ["acme"],
  );

  assert.ok(
    result.diagnostics.some(
      (diagnostic) => diagnostic.code === DIAGNOSTIC_CODES.themeInvalid,
    ),
  );

  const selection = resolveTheme(result.themes, "aws-console");

  assert.equal(selection.status, "resolved");

  if (selection.status !== "resolved") return;

  assert.equal(typeof selection.theme.types["aws:lambda"]?.fill, "string");
});

void test("an unknown theme base warns and falls back to default", () => {
  const result = loadExtensions(
    memoryHost({
      ...baseFiles(),
      "acme/themes/aws.json": {
        extends: "nope",
        types: { "aws:lambda": { fill: "#111111" } },
      },
    }),
    ["acme"],
  );

  assert.ok(
    result.diagnostics.some(
      (diagnostic) => diagnostic.code === DIAGNOSTIC_CODES.themeInvalid,
    ),
  );

  const selection = resolveTheme(result.themes, "aws-console");

  assert.equal(selection.status, "resolved");
});
