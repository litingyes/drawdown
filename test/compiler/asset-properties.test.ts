import assert from "node:assert/strict";
import test from "node:test";
import { compileText } from "@drawdown/compiler";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";

function codes(source: string, strict = false) {
  return compileText(source, {
    path: "assets.draw",
    strict,
  }).state.diagnostics.map((diagnostic) => diagnostic.code);
}

void test("icon and image properties validate on nodes", () => {
  const valid = `graph "G" {
  api: service "API" { icon: "drawdown:server" }
  db: database "DB" { icon: "none" }
  shot: node "Shot" { image: "https://example.com/a.png" }
  note: note "Note" { icon: "drawdown:note" }
}`;

  assert.deepEqual(codes(valid), []);
});

void test("a malformed icon reference is a Draft warning and a Strict error", () => {
  const source = `graph "G" {
  api: service "API" { icon: "server" }
}`;

  assert.deepEqual(codes(source), ["W_PROPERTY_INVALID"]);

  assert.deepEqual(codes(source, true), ["W_PROPERTY_INVALID"]);
});

void test("an empty icon or image is rejected", () => {
  assert.ok(
    codes(`graph "G" {
  api: service "API" { icon: "" }
}`).includes("W_PROPERTY_INVALID"),
  );

  assert.ok(
    codes(`graph "G" {
  api: service "API" { image: "" }
}`).includes("W_PROPERTY_INVALID"),
  );
});

void test("an object icon value is rejected by the string schema", () => {
  assert.ok(
    codes(`graph "G" {
  api: service "API" { icon: { name: "drawdown:server" } }
}`).includes("W_PROPERTY_INVALID"),
  );
});

void test("the capability manifest exposes the icon contract", () => {
  const registry = createRegistry(builtinVocabularies());

  const node = registry
    .manifest()
    .vocabularies.flatMap((vocabulary) => vocabulary.types)
    .find((type) => type.id === "graph:node");

  assert.equal(node?.schema?.properties?.["icon"]?.type, "string");

  assert.equal(node?.schema?.properties?.["image"]?.type, "string");
});
