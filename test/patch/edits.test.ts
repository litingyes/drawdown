import test from "node:test";
import assert from "node:assert/strict";
import { applyTextEdits, lineEndingOf } from "@drawdown/patch";

void test("edits apply in any order and preserve untouched text", () => {
  const text = "0123456789";

  const patched = applyTextEdits(text, [
    { start: 8, end: 10, newText: "XY" },
    { start: 2, end: 4, newText: "ab" },
    { start: 6, end: 6, newText: "-" },
  ]);

  assert.equal(patched, "01ab45-67XY");
});

void test("line endings are detected from the first break", () => {
  assert.equal(lineEndingOf("a\nb"), "\n");

  assert.equal(lineEndingOf("a\r\nb"), "\r\n");

  assert.equal(lineEndingOf("a\rb"), "\r");

  assert.equal(lineEndingOf("no break"), "\n");
});

void test("overlapping edits are rejected", () => {
  assert.throws(() =>
    applyTextEdits("abcdef", [
      { start: 1, end: 4, newText: "x" },
      { start: 3, end: 5, newText: "y" },
    ]),
  );
});
