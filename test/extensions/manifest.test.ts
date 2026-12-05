import assert from "node:assert/strict";
import test from "node:test";
import { DIAGNOSTIC_CODES } from "@drawdown/core";
import {
  loadExtensions,
  type ExtensionHost,
  type ExtensionLoadOptions,
} from "@drawdown/extensions";

const PACKAGE = "acme/package.json";
const VOCABULARY = "acme/vocabularies/aws.json";
const THEME = "acme/themes/aws.json";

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

function extensionManifest(overrides: Record<string, unknown> = {}) {
  return {
    apiVersion: "0.1",
    id: "acme.aws",
    engines: { drawdown: ">=0.1.0 <0.2.0" },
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
    types: [
      {
        id: "aws:lambda",
        extends: "graph:node",
        capabilities: [],
        shape: "rounded-rect",
        schema: {
          properties: { memory: { type: "integer", minimum: 0 } },
        },
      },
    ],
    traits: [{ id: "aws:managed" }],
    ...overrides,
  };
}

function theme(overrides: Record<string, unknown> = {}) {
  return {
    extends: "default",
    types: { "aws:lambda": { fill: "#fef3c7" } },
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

function codes(result: ReturnType<typeof load>) {
  return result.diagnostics.map((diagnostic) => diagnostic.code);
}

void test("a valid extension contributes a vocabulary and a theme", () => {
  const result = load({
    [PACKAGE]: { name: "@acme/aws", drawdown: extensionManifest() },
    [VOCABULARY]: vocabulary(),
    [THEME]: theme(),
  });

  assert.deepEqual(result.diagnostics, []);

  assert.equal(result.loaded.length, 1);

  assert.equal(result.loaded[0]?.id, "acme.aws");

  assert.ok(result.registry.resolveType("aws:lambda"));

  assert.ok(result.registry.resolveTrait("aws:managed"));

  assert.ok(result.registry.capabilitiesOf("aws:lambda").has("connectable"));

  assert.ok(
    result.registry
      .propertySchemasFor("aws:lambda", [])
      .some((source) => source.schema.properties?.["memory"] !== undefined),
  );

  assert.equal(result.themes[0]?.name, "aws-console");
});

void test("a missing package is reported", () => {
  const result = load({});

  assert.equal(result.loaded.length, 0);

  assert.deepEqual(codes(result), [DIAGNOSTIC_CODES.extensionInvalid]);
});

void test("a package without a drawdown manifest is reported", () => {
  const result = load({ [PACKAGE]: { name: "@acme/aws" } });

  assert.deepEqual(codes(result), [DIAGNOSTIC_CODES.extensionInvalid]);
});

void test("an incompatible apiVersion is skipped with a warning", () => {
  const result = load({
    [PACKAGE]: {
      drawdown: extensionManifest({ apiVersion: "9.9" }),
    },
    [VOCABULARY]: vocabulary(),
  });

  assert.deepEqual(codes(result), [DIAGNOSTIC_CODES.extensionIncompatible]);

  assert.equal(result.loaded.length, 0);

  assert.equal(result.registry.resolveType("aws:lambda"), undefined);
});

void test("an incompatible engines range is skipped with a warning", () => {
  const result = load(
    {
      [PACKAGE]: {
        drawdown: extensionManifest({
          engines: { drawdown: ">=1.0.0" },
        }),
      },
      [VOCABULARY]: vocabulary(),
    },
    ["acme"],
    { hostVersion: "0.1.0" },
  );

  assert.deepEqual(codes(result), [DIAGNOSTIC_CODES.extensionIncompatible]);

  assert.equal(result.loaded.length, 0);
});

void test("an invalid engines range is an error", () => {
  const result = load({
    [PACKAGE]: {
      drawdown: extensionManifest({
        engines: { drawdown: "one two" },
      }),
    },
  });

  assert.deepEqual(codes(result), [DIAGNOSTIC_CODES.extensionInvalid]);
});

void test("a missing extension specifier is reported", () => {
  const result = load({}, ["missing"]);

  assert.deepEqual(codes(result), [DIAGNOSTIC_CODES.extensionInvalid]);
});

void test("a duplicate extension id is a conflict", () => {
  const result = load(
    {
      "acme/a/package.json": {
        drawdown: extensionManifest({ id: "acme.aws" }),
      },
      "acme/a/vocabularies/aws.json": vocabulary(),
      "acme/a/themes/aws.json": theme(),
      "acme/b/package.json": {
        drawdown: extensionManifest({
          id: "acme.aws",
          provides: { vocabularies: ["./vocabularies/acme.json"] },
        }),
      },
      "acme/b/vocabularies/acme.json": {
        prefix: "acme",
        types: [{ id: "acme:fn", extends: "graph:node" }],
      },
    },
    ["acme/a", "acme/b"],
  );

  assert.ok(codes(result).includes(DIAGNOSTIC_CODES.extensionConflict));

  assert.equal(result.loaded.length, 1);
});

void test("a built-in prefix cannot be claimed", () => {
  const result = load({
    [PACKAGE]: {
      drawdown: extensionManifest({
        provides: { vocabularies: ["./vocabularies/graph.json"] },
      }),
    },
    "acme/vocabularies/graph.json": {
      prefix: "graph",
      types: [{ id: "graph:test", extends: "graph:node" }],
    },
  });

  assert.ok(codes(result).includes(DIAGNOSTIC_CODES.extensionConflict));

  assert.equal(result.loaded.length, 0);
});

void test("a duplicate type inside one vocabulary is a conflict", () => {
  const result = load({
    [PACKAGE]: { drawdown: extensionManifest() },
    [VOCABULARY]: vocabulary({
      types: [{ id: "aws:lambda" }, { id: "aws:lambda" }],
    }),
  });

  assert.ok(codes(result).includes(DIAGNOSTIC_CODES.extensionConflict));

  assert.equal(result.loaded.length, 0);
});

void test("an unknown extends target is an error", () => {
  const result = load({
    [PACKAGE]: { drawdown: extensionManifest() },
    [VOCABULARY]: vocabulary({
      types: [{ id: "aws:lambda", extends: "nope:missing" }],
    }),
  });

  assert.deepEqual(codes(result), [DIAGNOSTIC_CODES.extensionInvalid]);
});

void test("an invalid property schema is an error", () => {
  const result = load({
    [PACKAGE]: { drawdown: extensionManifest() },
    [VOCABULARY]: vocabulary({
      types: [
        {
          id: "aws:lambda",
          schema: { properties: { memory: { type: "integer", minimum: "x" } } },
        },
      ],
    }),
  });

  assert.deepEqual(codes(result), [DIAGNOSTIC_CODES.extensionInvalid]);
});

void test("a provide path cannot escape the package", () => {
  const result = load({
    [PACKAGE]: {
      drawdown: extensionManifest({
        provides: { vocabularies: ["../secret.json"] },
      }),
    },
  });

  assert.deepEqual(codes(result), [DIAGNOSTIC_CODES.extensionInvalid]);

  assert.equal(result.loaded.length, 0);
});

void test("unsupported provide kinds warn and are ignored", () => {
  const result = load({
    [PACKAGE]: {
      drawdown: extensionManifest({
        provides: {
          vocabularies: ["./vocabularies/aws.json"],
          shapes: ["./shapes/aws.json"],
        },
      }),
    },
    [VOCABULARY]: vocabulary(),
  });

  assert.deepEqual(codes(result), [DIAGNOSTIC_CODES.extensionUnsupported]);

  assert.equal(result.loaded.length, 1);

  assert.ok(result.registry.resolveType("aws:lambda"));
});

void test("a failed vocabulary rolls back the whole extension", () => {
  const result = load({
    [PACKAGE]: {
      drawdown: extensionManifest({
        provides: {
          vocabularies: ["./vocabularies/aws.json", "./vocabularies/bad.json"],
        },
      }),
    },
    [VOCABULARY]: vocabulary(),
    "acme/vocabularies/bad.json": {
      prefix: "acme",
      types: [{ id: "acme:fn", extends: "nope:missing" }],
    },
  });

  assert.ok(codes(result).includes(DIAGNOSTIC_CODES.extensionInvalid));

  assert.equal(result.registry.resolveType("aws:lambda"), undefined);

  assert.equal(result.loaded.length, 0);
});

void test("a later extension can extend an earlier extension type", () => {
  const result = load(
    {
      "acme/a/package.json": {
        drawdown: extensionManifest({
          id: "acme.aws",
          provides: { vocabularies: ["./vocabularies/aws.json"] },
        }),
      },
      "acme/a/vocabularies/aws.json": vocabulary(),
      "acme/b/package.json": {
        drawdown: extensionManifest({
          id: "acme.fn",
          provides: { vocabularies: ["./vocabularies/acme.json"] },
        }),
      },
      "acme/b/vocabularies/acme.json": {
        prefix: "acme",
        types: [{ id: "acme:fn", extends: "aws:lambda" }],
      },
    },
    ["acme/a", "acme/b"],
  );

  assert.deepEqual(result.diagnostics, []);

  assert.equal(result.loaded.length, 2);

  assert.ok(result.registry.capabilitiesOf("acme:fn").has("connectable"));
});

void test("loading is deterministic", () => {
  const files = {
    [PACKAGE]: { drawdown: extensionManifest() },
    [VOCABULARY]: vocabulary(),
    [THEME]: theme(),
  };

  const first = load(files);
  const second = load(files);

  assert.deepEqual(first.registry.manifest(), second.registry.manifest());

  assert.deepEqual(first.diagnostics, second.diagnostics);

  assert.deepEqual(first.themes, second.themes);
});
