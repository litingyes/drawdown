import assert from "node:assert/strict";
import test from "node:test";
import { compileText } from "@drawdown/compiler";
import { DEFAULT_GEOMETRY, resolveTheme } from "@drawdown/theme";

function compiled(source: string, strict = false) {
  return compileText(source, { path: "theme.draw", strict });
}

void test("icon presentation tokens become theme spec fields", () => {
  const result = compiled(`graph "G" {
  theme "Assets" {
    geometry: { iconSize: 40, iconPadding: 4, iconLabelGap: 10, imageWidth: 96, imageHeight: 64 }
    types: {
      database: { icon: "drawdown:database", iconForm: "circle", iconPosition: "top", imageFit: "stretch" }
    }
  }
  db: database "DB"
}`);

  assert.equal(result.state.status, "valid");

  const spec = result.themes[0];

  assert.ok(spec);

  assert.deepEqual(spec.geometry, {
    iconSize: 40,
    iconPadding: 4,
    iconLabelGap: 10,
    imageWidth: 96,
    imageHeight: 64,
  });

  assert.deepEqual(spec.types["graph:database"], {
    icon: "drawdown:database",
    iconForm: "circle",
    iconPosition: "top",
    imageFit: "stretch",
  });
});

void test("icon tokens inherit and null clears an inherited icon", () => {
  const result = compiled(`graph "G" {
  theme "Base" {
    types: { database: { icon: "drawdown:database", iconForm: "rounded" } }
  }
  theme "Plain" {
    extends: "Base"
    types: { database: { icon: null } }
  }
  db: database "DB"
}`);

  assert.equal(result.state.status, "valid");

  const base = resolveTheme(result.themes, "Base");
  const plain = resolveTheme(result.themes, "Plain");

  assert.equal(base.status, "resolved");

  assert.equal(plain.status, "resolved");

  if (base.status !== "resolved" || plain.status !== "resolved") {
    throw new Error("unreachable");
  }

  assert.equal(base.theme.types["graph:database"]?.icon, "drawdown:database");

  assert.equal(plain.theme.types["graph:database"]?.icon, null);

  assert.equal(plain.theme.types["graph:database"]?.iconForm, "rounded");
});

void test("invalid icon tokens warn in Draft and error in Strict", () => {
  const source = `graph "G" {
  theme "Bad" {
    types: {
      database: { icon: "not-a-reference", iconForm: "triangle", iconSize: 0, imageFit: "fill" }
    }
    geometry: { iconSize: 0, iconPadding: -1, imageWidth: 0 }
  }
  db: database "DB"
}`;

  const draft = compiled(source);

  assert.equal(draft.state.status, "valid");

  assert.ok(
    draft.state.diagnostics.some(
      (diagnostic) => diagnostic.code === "W_THEME_INVALID",
    ),
  );

  const strict = compiled(source, true);

  assert.equal(strict.state.status, "invalid");
});

void test("built-in themes keep the asset geometry defaults", () => {
  assert.equal(DEFAULT_GEOMETRY.iconSize, 48);

  assert.equal(DEFAULT_GEOMETRY.iconPadding, 6);

  assert.equal(DEFAULT_GEOMETRY.iconLabelGap, 6);

  assert.equal(DEFAULT_GEOMETRY.imageWidth, 80);

  assert.equal(DEFAULT_GEOMETRY.imageHeight, 80);
});
