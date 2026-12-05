import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { EXAMPLE_PAGES } from "../../docs/.vitepress/examples/catalog/types.ts";

const docs = fileURLToPath(new URL("../../docs/", import.meta.url));

void test("every examples page exists in both locales", () => {
  for (const page of EXAMPLE_PAGES) {
    assert.ok(
      existsSync(`${docs}examples/${page.slug}.md`),
      `missing docs/examples/${page.slug}.md`,
    );

    assert.ok(
      existsSync(`${docs}zh/examples/${page.slug}.md`),
      `missing docs/zh/examples/${page.slug}.md`,
    );
  }
});

void test("the playground exists in both locales", () => {
  assert.ok(existsSync(`${docs}playground.md`));

  assert.ok(existsSync(`${docs}zh/playground.md`));
});

void test("the view selection specification exists in both locales", () => {
  assert.ok(existsSync(`${docs}spec/view-selection.md`));

  assert.ok(existsSync(`${docs}zh/spec/view-selection.md`));
});

void test("the theme specification exists in both locales", () => {
  assert.ok(existsSync(`${docs}spec/theme-dsl.md`));

  assert.ok(existsSync(`${docs}zh/spec/theme-dsl.md`));
});

void test("the layout constraints specification exists in both locales", () => {
  assert.ok(existsSync(`${docs}spec/layout-constraints.md`));

  assert.ok(existsSync(`${docs}zh/spec/layout-constraints.md`));
});

void test("the compound layout specification exists in both locales", () => {
  assert.ok(existsSync(`${docs}spec/compound-layout.md`));

  assert.ok(existsSync(`${docs}zh/spec/compound-layout.md`));
});

void test("the stable layout specification exists in both locales", () => {
  assert.ok(existsSync(`${docs}spec/stable-layout.md`));

  assert.ok(existsSync(`${docs}zh/spec/stable-layout.md`));
});

void test("the extension manifest specification exists in both locales", () => {
  assert.ok(existsSync(`${docs}spec/extension-manifest.md`));

  assert.ok(existsSync(`${docs}zh/spec/extension-manifest.md`));
});

void test("the icon asset specification exists in both locales", () => {
  assert.ok(existsSync(`${docs}spec/icon-assets.md`));

  assert.ok(existsSync(`${docs}zh/spec/icon-assets.md`));
});

void test("the icons RFC exists in both locales", () => {
  assert.ok(existsSync(`${docs}rfc/0008-icons.md`));

  assert.ok(existsSync(`${docs}zh/rfc/0008-icons.md`));
});
