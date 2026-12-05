import assert from "node:assert/strict";
import test from "node:test";
import { compileText } from "@drawdown/compiler";
import {
  DEFAULT_INTENT,
  layout,
  relayout,
  type NodeAssetPlan,
} from "@drawdown/layout";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import { project } from "@drawdown/view";

const registry = createRegistry(builtinVocabularies());

function viewOf(source: string) {
  const result = compileText(source, { path: "assets.draw" });

  assert.equal(result.state.status, "valid");

  if (result.state.status !== "valid") throw new Error("unreachable");

  return project(result.state.document, { registry });
}

function node(layoutResult: ReturnType<typeof layout>, id: string) {
  const found = layoutResult.nodes.find((candidate) => candidate.id === id);

  assert.ok(found);

  return found;
}

const SOURCE = `graph "Assets" {
  api: service "API"
  db: database "DB"
  api -> db
}`;

const icon: NodeAssetPlan = {
  kind: "icon",
  reference: "test:server",
  form: "none",
  position: "bottom",
  iconSize: 48,
};

void test("an icon-only node sizes to the glyph", () => {
  const result = layout(viewOf(`graph "Assets" { api: service "" }`), {
    assets: { api: icon },
  });

  const api = node(result, "api");

  assert.equal(api.width, 48);

  assert.equal(api.height, 48);

  assert.equal(api.asset?.kind, "icon");
});

void test("an icon node with a label adds the label band below", () => {
  const result = layout(viewOf(SOURCE), { assets: { api: icon } });

  const api = node(result, "api");

  assert.equal(api.width, 48);

  assert.equal(api.height, 48 + 6 + 20);

  assert.equal(api.asset?.labelHeight, 20);
});

void test("a framed icon is inset by the padding and bypasses the width floor", () => {
  const square = layout(viewOf(SOURCE), {
    assets: { api: { ...icon, form: "square" } },
  });

  const circle = layout(viewOf(SOURCE), {
    assets: { api: { ...icon, form: "circle" } },
  });

  assert.equal(node(square, "api").width, 60);

  assert.equal(node(square, "api").height, 60 + 6 + 20);

  assert.equal(node(circle, "api").width, 79.88);

  const circleAsset = node(circle, "api").asset;

  assert.equal(circleAsset?.kind, "icon");

  if (circleAsset?.kind === "icon") {
    assert.equal(circleAsset.glyphSize, 48);
  }
});

void test("top and bottom placement keep the same node box", () => {
  const bottom = layout(viewOf(SOURCE), { assets: { api: icon } });

  const top = layout(viewOf(SOURCE), {
    assets: { api: { ...icon, position: "top" } },
  });

  assert.deepEqual(node(bottom, "api").width, node(top, "api").width);

  assert.deepEqual(node(bottom, "api").height, node(top, "api").height);
});

void test("an image node uses its declared box", () => {
  const result = layout(viewOf(SOURCE), {
    assets: {
      db: {
        kind: "image",
        href: "https://example.com/db.png",
        position: "bottom",
        width: 96,
        height: 64,
        fit: "contain",
      },
    },
  });

  const db = node(result, "db");

  assert.equal(db.width, Math.max(96, 24 + 8));

  assert.equal(db.height, 64 + 6 + 20);

  assert.equal(db.asset?.kind, "image");
});

void test("nodes without assets keep the V1 geometry", () => {
  const result = layout(viewOf(SOURCE), { assets: { api: icon } });
  const plain = node(result, "db");

  assert.equal(plain.height, DEFAULT_INTENT.nodeHeight);

  assert.ok(plain.width >= DEFAULT_INTENT.minNodeWidth);

  assert.equal(plain.asset, undefined);
});

void test("the geometry key ignores a reference change but follows form", () => {
  const view = viewOf(SOURCE);
  const first = relayout(view, undefined, { assets: { api: icon } });

  const same = relayout(view, first.state, {
    assets: { api: { ...icon, reference: "test:other" } },
  });

  assert.equal(same.geometry, "reused");

  const sameAsset = node(same.state.layout, "api").asset;

  assert.equal(sameAsset?.kind, "icon");

  if (sameAsset?.kind === "icon") {
    assert.equal(sameAsset.reference, "test:other");
  }

  const framed = relayout(view, first.state, {
    assets: { api: { ...icon, form: "square" } },
  });

  assert.equal(framed.geometry, "recomputed");

  assert.equal(node(framed.state.layout, "api").width, 60);
});

void test("a label change still recomputes an asset node", () => {
  const first = relayout(viewOf(SOURCE), undefined, { assets: { api: icon } });

  const renamed = viewOf(`graph "Assets" {
  api: service "A much longer label"
  db: database "DB"
  api -> db
}`);

  const second = relayout(renamed, first.state, { assets: { api: icon } });

  assert.equal(second.geometry, "recomputed");

  assert.ok(node(second.state.layout, "api").width > 48);
});

void test("an asset node inside a compound container stays inside its frame", () => {
  const result = layout(
    viewOf(`graph "Assets" {
  backend: group "Backend" {
    api: service "API"
  }
}`),
    { assets: { "backend.api": icon } },
  );

  const group = result.groups.find((item) => item.id === "backend");
  const api = node(result, "backend.api");

  assert.ok(group);

  assert.ok(group.x <= api.x);

  assert.ok(group.y <= api.y);

  assert.ok(group.x + group.width >= api.x + api.width);

  assert.ok(group.y + group.height >= api.y + api.height);
});

void test("asset sizes are deterministic", () => {
  const view = viewOf(SOURCE);
  const options = { assets: { api: icon } };

  assert.deepEqual(layout(view, options), layout(view, options));
});
