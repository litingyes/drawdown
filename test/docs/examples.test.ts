import assert from "node:assert/strict";
import test from "node:test";
import { renderSource } from "../../docs/.vitepress/lib/drawdown.ts";
import { EXAMPLES } from "../../docs/.vitepress/examples/catalog/index.ts";
import {
  EXAMPLE_PAGES,
  type ExamplePage,
} from "../../docs/.vitepress/examples/catalog/types.ts";
import { loadExamples } from "../../docs/.vitepress/examples/load.ts";

const data = loadExamples();
const pageIds = new Set(EXAMPLE_PAGES.map((page) => page.id));

void test("example ids are unique and every generated page has an example", () => {
  const ids = new Set<string>();

  const generated: ReadonlySet<ExamplePage> = new Set([
    "overview",
    "model",
    "relationships",
    "views",
    "themes",
    "icons",
    "compiler",
  ]);

  for (const example of EXAMPLES) {
    assert.ok(!ids.has(example.id), `duplicate example id: ${example.id}`);

    ids.add(example.id);

    assert.ok(pageIds.has(example.page));

    assert.ok(example.title.en.length > 0);

    assert.ok(example.title.zh.length > 0);

    assert.ok(example.summary.en.length > 0);

    assert.ok(example.summary.zh.length > 0);
  }

  for (const page of EXAMPLE_PAGES) {
    if (!generated.has(page.id)) continue;

    assert.ok(
      EXAMPLES.some((example) => example.page === page.id),
      `page ${page.id} has no example`,
    );
  }
});

void test("the manifest carries property schemas into the docs", () => {
  const service = data.manifest.types.find(
    (type) => type.id === "graph:service",
  );

  const node = data.manifest.types.find((type) => type.id === "graph:node");

  assert.equal(service?.schema?.properties?.["memory"]?.type, "integer");

  assert.equal(node?.schema?.properties?.["tags"]?.type, "array");
});

void test("the gallery only points at existing examples", () => {
  assert.ok(data.gallery.length >= 6);

  for (const id of data.gallery) {
    assert.ok(data.examples[id], `missing gallery example: ${id}`);
  }
});

void test("every example renders the documented status and diagnostics", () => {
  for (const spec of EXAMPLES) {
    const view = data.examples[spec.id];

    assert.ok(view, `missing rendered example: ${spec.id}`);

    assert.equal(
      view.status,
      spec.expect ?? "valid",
      `status mismatch for ${spec.id}`,
    );

    for (const code of spec.diagnosticCodes ?? []) {
      assert.ok(
        view.diagnostics.some((diagnostic) => diagnostic.code === code),
        `${spec.id} is missing diagnostic ${code}`,
      );
    }

    if ((spec.expect ?? "valid") === "valid") {
      assert.ok(view.svg?.startsWith("<svg"), `${spec.id} has no svg`);
    } else {
      assert.equal(view.svg, undefined, `${spec.id} should not render`);
    }
  }
});

void test("rendering is deterministic for every example", () => {
  for (const spec of EXAMPLES) {
    const first = renderSource(spec.source, {
      direction: spec.direction,
      strict: spec.strict,
      theme: spec.theme,
      ...(spec.view === undefined ? {} : { view: spec.view }),
    });

    const second = renderSource(spec.source, {
      direction: spec.direction,
      strict: spec.strict,
      theme: spec.theme,
      ...(spec.view === undefined ? {} : { view: spec.view }),
    });

    assert.equal(first.svg, second.svg, `${spec.id} is not deterministic`);
  }
});

void test("direction variants cover all four directions", () => {
  const view = data.examples["view-direction"];

  assert.ok(view?.variants?.directions);

  assert.deepEqual(Object.keys(view.variants.directions).toSorted(), [
    "down",
    "left",
    "right",
    "up",
  ]);

  for (const variant of Object.values(view.variants.directions)) {
    assert.equal(variant?.status, "valid");

    assert.ok(variant?.svg?.startsWith("<svg"));
  }
});

void test("theme variants keep the same layout", () => {
  const view = data.examples["theme-shapes"];

  assert.ok(view?.variants?.themes?.default);

  assert.ok(view?.variants?.themes?.blueprint);

  assert.notEqual(
    view.variants.themes.default.svg,
    view.variants.themes.blueprint.svg,
  );

  assert.equal(
    view.variants.themes.default.width,
    view.variants.themes.blueprint.width,
  );

  assert.equal(
    view.variants.themes.default.height,
    view.variants.themes.blueprint.height,
  );
});

void test("strict variants upgrade warnings and incompleteness", () => {
  for (const id of [
    "compile-incomplete",
    "compile-unknown",
    "compile-properties",
    "compile-theme-invalid",
  ]) {
    const view = data.examples[id];

    assert.ok(view?.variants?.strict);

    assert.equal(view.variants.strict.draft.status, view.status);

    assert.equal(view.variants.strict.strict.status, "invalid");
  }
});

void test("inspect examples expose the document, draft and locations", () => {
  const valid = data.examples["compile-valid"];
  const recover = data.examples["compile-recover"];

  assert.ok(valid?.document);

  assert.ok(valid?.locations && valid.locations.length > 0);

  assert.ok(recover?.draft);

  assert.ok(recover?.locations && recover.locations.length > 0);
});

void test("example pages map to known ids", () => {
  const pages = new Set<ExamplePage>(EXAMPLE_PAGES.map((page) => page.id));

  for (const example of EXAMPLES) assert.ok(pages.has(example.page));
});

void test("a selected view filters the rendered example", () => {
  const selected = data.examples["view-select"];

  assert.ok(selected);

  assert.equal(selected.view, "Clients and services");

  assert.match(selected.svg ?? "", /data-semantic-id="api"/);

  assert.doesNotMatch(selected.svg ?? "", /data-semantic-id="events"/);

  assert.doesNotMatch(selected.svg ?? "", /data-semantic-id="legacy"/);

  const all = renderSource(selected.source);

  assert.equal(all.status, "valid");

  assert.match(all.svg ?? "", /data-semantic-id="events"/);
});

void test("view-level groups reach the rendered example", () => {
  const grouped = data.examples["view-layer-groups"];

  assert.ok(grouped);

  assert.equal(grouped.view, "Layers");

  assert.match(grouped.svg ?? "", /Clients/);

  assert.match(grouped.svg ?? "", /Services/);

  assert.match(grouped.svg ?? "", /Storage/);

  assert.match(grouped.svg ?? "", /~vg:Layers:Clients/);

  assert.doesNotMatch(grouped.svg ?? "", /data-semantic-id="group:/);
});

void test("a declared theme changes paint but not layout", () => {
  const paper = data.examples["theme-custom"];
  const night = data.examples["theme-custom-night"];

  assert.ok(paper);

  assert.ok(night);

  assert.equal(paper.status, "valid");

  assert.equal(night.status, "valid");

  assert.notEqual(paper.svg, night.svg);

  assert.equal(paper.width, night.width);

  assert.equal(paper.height, night.height);

  assert.match(paper.svg ?? "", /#fffdf7/);

  assert.match(night.svg ?? "", /#0f172a/);
});
