import assert from "node:assert/strict";
import test from "node:test";
import {
  convertIconBody,
  createIconRegistry,
  defaultIconRegistry,
  normalizeIconReference,
  getIconData,
  iconBox,
  parseIconPack,
  validateImageUrl,
  type IconifyJSON,
} from "@drawdown/icons";

const PACK: IconifyJSON = {
  prefix: "test",
  width: 24,
  height: 24,
  icons: {
    box: {
      body: '<rect x="2" y="3" width="20" height="18" rx="2" fill="currentColor"/>',
    },
    arc: {
      body: '<path d="M2 12a10 10 0 0 1 20 0" fill="none" stroke="currentColor"/>',
    },
  },
  aliases: {
    square: { parent: "box", hFlip: true },
    deep: { parent: "square", vFlip: true, rotate: 1 },
  },
};

function registry() {
  const parsed = parseIconPack("test", PACK);

  assert.equal(parsed.status, "ok");

  if (parsed.status !== "ok") throw new Error("unreachable");

  return createIconRegistry([parsed.pack]);
}

void test("icon references split into a pack and an icon", () => {
  assert.deepEqual(normalizeIconReference("fa:user"), {
    pack: "fa",
    name: "user",
  });

  assert.equal(normalizeIconReference("user"), undefined);

  assert.equal(normalizeIconReference("fa:"), undefined);

  assert.equal(normalizeIconReference("none"), undefined);
});

void test("a pack validates its icons and aliases", () => {
  assert.equal(parseIconPack("test", PACK).status, "ok");

  assert.equal(parseIconPack("bad name", PACK).status, "invalid");

  assert.equal(parseIconPack("test", { prefix: "x" }).status, "invalid");

  assert.equal(
    parseIconPack("test", { icons: { box: { body: 1 } } }).status,
    "invalid",
  );

  assert.equal(
    parseIconPack("test", { icons: {}, aliases: { a: { parent: 1 } } }).status,
    "invalid",
  );
});

void test("resolution follows aliases and applies dimensions", () => {
  const icons = registry();
  const box = icons.resolve("test:box");
  const square = icons.resolve("test:square");
  const deep = icons.resolve("test:deep");

  assert.equal(box.status, "ok");

  assert.equal(square.status, "ok");

  assert.equal(deep.status, "ok");

  if (box.status !== "ok") throw new Error("unreachable");

  assert.deepEqual(box.glyph.viewBox, [0, 0, 24, 24]);
});

void test("pack dimensions, flips and rotation reach the glyph", () => {
  const parsed = parseIconPack("test", PACK);

  assert.equal(parsed.status, "ok");

  if (parsed.status !== "ok") throw new Error("unreachable");

  const icon = getIconData(parsed.pack.icons, "deep");

  assert.ok(icon);

  if (icon === undefined) throw new Error("unreachable");

  assert.equal(icon.width, 24);

  assert.equal(icon.height, 24);

  assert.equal(icon.vFlip, true);

  const box = iconBox(icon);

  assert.equal(box.viewBox[2], 24);

  assert.match(box.transform ?? "", /rotate\(-90|rotate\(90|rotate\(180/);

  const glyph = registry().resolve("test:deep");

  assert.equal(glyph.status, "ok");

  if (glyph.status !== "ok") throw new Error("unreachable");

  assert.equal(glyph.glyph.nodes[0]?.tag, "g");
});

void test("unknown packs and icons are missing, not thrown", () => {
  const icons = registry();
  const missingPack = icons.resolve("nope:thing");
  const missingIcon = icons.resolve("test:absent");
  const unknown = icons.resolve("nope:thing");

  assert.equal(missingPack.status, "missing");

  assert.equal(missingIcon.status, "missing");

  assert.equal(unknown, missingPack);

  assert.equal(
    defaultIconRegistry().resolve("drawdown:server").status,
    "missing",
  );
});

void test("an icon body is sanitized to an allow-list", () => {
  const converted = convertIconBody(
    [
      "<script>alert(1)</script>",
      "<foreignObject><div>bad</div></foreignObject>",
      '<use href="#x"/>',
      '<image href="https://example.com/x.png"/>',
      '<defs><linearGradient id="g"></linearGradient></defs>',
      '<rect x="0" y="0" width="10" height="10" fill="url(#g)" onload="alert(1)" class="x" style="fill:red"/>',
      '<path d="M0 0L10 10" stroke="red"/>',
      '<text x="1" y="2" fill="#fff">ok &amp; fine</text>',
    ].join(""),
  );

  assert.equal(converted.simplified, true);

  const serialized = JSON.stringify(converted.nodes);

  assert.doesNotMatch(
    serialized,
    /script|foreignObject|onload|http|xlink|url\(/,
  );

  assert.match(serialized, /currentColor/);

  assert.match(serialized, /ok & fine/);
});

void test("active attributes and unsafe path data are dropped", () => {
  const converted = convertIconBody(
    '<path d="javascript:alert(1)" fill="red"/><rect width="10" height="10" onpointerenter="x"/>',
  );

  assert.equal(converted.simplified, true);

  assert.equal(converted.nodes.length, 1);

  assert.equal(converted.nodes[0]?.tag, "rect");
});

void test("image URLs only accept safe schemes", () => {
  assert.equal(validateImageUrl("https://example.com/a.png").status, "ok");

  assert.equal(
    validateImageUrl("http://example.com/a.png", { external: false }).status,
    "invalid",
  );

  assert.equal(
    validateImageUrl("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB")
      .status,
    "ok",
  );

  assert.equal(
    validateImageUrl("data:image/svg+xml;base64,PHN2Zz4=").status,
    "invalid",
  );

  assert.equal(validateImageUrl("javascript:alert(1)").status, "invalid");

  assert.equal(validateImageUrl("/relative.png").status, "invalid");
});

void test("no icon name can reach a prototype property", () => {
  assert.equal(parseIconPack("test", { icons: {} }).status, "ok");

  const icons = createIconRegistry([
    {
      name: "test",
      icons: { prefix: "test", icons: {} },
    },
  ]);

  assert.equal(icons.resolve("test:constructor").status, "missing");

  assert.equal(icons.resolve("test:__proto__").status, "missing");
});

void test("resolution is deterministic", () => {
  const first = registry().resolve("test:deep");

  const second = registry().resolve("test:deep");

  assert.deepEqual(first, second);
});
