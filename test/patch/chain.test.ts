import test from "node:test";
import assert from "node:assert/strict";
import { canonicalJson } from "@drawdown/core";
import { compileText } from "@drawdown/compiler";
import { applyOperations, type Operation } from "@drawdown/operations";
import { applyOperationsToText, applyTextEdits } from "@drawdown/patch";

function compiled(text: string) {
  const result = compileText(text, { path: "test.draw" });

  assert.equal(
    result.state.status,
    "valid",
    result.state.diagnostics.map((diagnostic) => diagnostic.message).join("; "),
  );

  if (result.state.status !== "valid") throw new Error("unreachable");

  return result.state.document;
}

function patch(source: string, operations: Operation[]) {
  const result = applyOperationsToText(source, operations, {
    path: "test.draw",
  });

  if (result.status === "applied") {
    assert.equal(applyTextEdits(source, result.edits), result.text);

    assertOnlyEditsChanged(source, result);
  }

  return result;
}

function assertOnlyEditsChanged(
  source: string,
  result: ReturnType<typeof patch>,
) {
  let sourceCursor = 0;
  let patchedCursor = 0;

  for (const edit of result.edits) {
    const kept = edit.start - sourceCursor;

    assert.equal(
      result.text.slice(patchedCursor, patchedCursor + kept),
      source.slice(sourceCursor, edit.start),
    );

    sourceCursor = edit.end;

    patchedCursor += kept + edit.newText.length;
  }

  assert.equal(result.text.slice(patchedCursor), source.slice(sourceCursor));
}

function assertOperationResult(
  source: string,
  operations: Operation[],
  result: ReturnType<typeof patch>,
) {
  const before = compiled(source);
  const applied = applyOperations(before, operations);

  assert.equal(applied.status, "applied");

  assert.equal(canonicalJson(result.document), canonicalJson(applied.document));
}

const CHAIN = "graph {\n  a\n  b\n  c\n  a -> b -> c\n}\n";

void test("updating the last link keeps the untouched head as a chain", () => {
  const operations: Operation[] = [
    { op: "updateRelationship", id: "~e:b->c", patch: { name: "x" } },
  ];

  const result = patch(CHAIN, operations);

  assert.equal(result.status, "applied");

  assert.match(result.text, /\n {2}a -> b\n/);

  assert.match(result.text, /\n {2}b -> c: "x" \{\n {4}id: "~e:b->c"\n {2}\}/);

  assertOperationResult(CHAIN, operations, result);
});

void test("updating the first link keeps the untouched tail as a chain", () => {
  const operations: Operation[] = [
    { op: "updateRelationship", id: "~e:a->b", patch: { name: "x" } },
  ];

  const result = patch(CHAIN, operations);

  assert.equal(result.status, "applied");

  assert.match(result.text, /\n {2}a -> b: "x" \{\n {4}id: "~e:a->b"\n {2}\}/);

  assert.match(result.text, /\n {2}b -> c\n/);

  assertOperationResult(CHAIN, operations, result);
});

void test("removing a middle link leaves the untouched runs", () => {
  const source = "graph {\n  a\n  b\n  c\n  d\n  a -> b -> c -> d\n}\n";
  const operations: Operation[] = [{ op: "removeRelationship", id: "~e:b->c" }];
  const result = patch(source, operations);

  assert.equal(result.status, "applied");

  assert.match(result.text, /\n {2}a -> b\n {2}c -> d\n/);

  assert.doesNotMatch(result.text, /b -> c/);

  assertOperationResult(source, operations, result);
});

void test("removing a link leaves the surviving links with their ids", () => {
  const source = "graph {\n  a\n  b\n  c\n  d\n  a -> b -> c -> d\n}\n";
  const operations: Operation[] = [{ op: "removeRelationship", id: "~e:a->b" }];
  const result = patch(source, operations);

  assert.equal(result.status, "applied");

  assert.match(result.text, /\n {2}b -> c -> d\n/);

  assertOperationResult(source, operations, result);
});

void test("a chain link whose id would shift is split out with its id", () => {
  const source = "graph {\n  a\n  b\n  c\n  b -> c\n  a -> b -> c\n}\n";
  const operations: Operation[] = [{ op: "removeRelationship", id: "~e:b->c" }];
  const result = patch(source, operations);

  assert.equal(result.status, "applied");

  assert.match(result.text, /\n {2}a -> b\n/);

  assert.match(result.text, /\n {2}b -> c \{\n {4}id: "~e:b->c#1"\n {2}\}/);

  assertOperationResult(source, operations, result);
});

void test("a chain link update rewrites the endpoints of a moved element", () => {
  const source =
    'graph {\n  a: service "A"\n  b: service "B"\n  c: service "C"\n  g: group "G" {\n  }\n  a -> b -> c\n}\n';

  const operations: Operation[] = [
    { op: "moveElement", id: "a", parentId: "g" },
    { op: "updateRelationship", id: "~e:b->c", patch: { name: "x" } },
  ];

  const result = patch(source, operations);

  assert.equal(result.status, "applied");

  assert.match(result.text, /\n {2}g\.a -> b\n/);

  assert.match(result.text, /b -> c: "x"/);

  assertOperationResult(source, operations, result);
});

void test("a chain link can change direction", () => {
  const operations: Operation[] = [
    {
      op: "updateRelationship",
      id: "~e:b->c",
      patch: { type: "graph:bidirectional-edge" },
    },
  ];

  const result = patch(CHAIN, operations);

  assert.equal(result.status, "applied");

  assert.match(result.text, /\n {2}b <-> c \{\n {4}id: "~e:b->c"\n {2}\}/);

  assertOperationResult(CHAIN, operations, result);
});

void test("an untouched run keeps the operator it was written with", () => {
  const source = "graph {\n  a\n  b\n  c\n  a <- b -> c\n}\n";

  const operations: Operation[] = [
    { op: "updateRelationship", id: "~e:b->c", patch: { name: "x" } },
  ];

  const result = patch(source, operations);

  assert.equal(result.status, "applied");

  assert.match(result.text, /\n {2}a <- b\n/);

  assert.match(result.text, /\n {2}b -> c: "x"/);

  assertOperationResult(source, operations, result);
});

void test("duplicate bases keep their positional ids", () => {
  const source = "graph {\n  a\n  b\n  a -> b -> a -> b\n}\n";
  const operations: Operation[] = [{ op: "removeRelationship", id: "~e:a->b" }];
  const result = patch(source, operations);

  assert.equal(result.status, "applied");

  assert.match(result.text, /\n {2}b -> a\n/);

  assert.match(result.text, /\n {2}a -> b \{\n {4}id: "~e:a->b#1"\n {2}\}/);

  assertOperationResult(source, operations, result);
});

void test("removing every link of a chain deletes the statement", () => {
  const result = patch(CHAIN, [
    { op: "removeRelationship", id: "~e:a->b" },
    { op: "removeRelationship", id: "~e:b->c" },
  ]);

  assert.equal(result.status, "applied");

  assert.doesNotMatch(result.text, /->/);
});

void test("a chain link without a text form fails atomically", () => {
  const result = patch(CHAIN, [
    {
      op: "updateRelationship",
      id: "~e:b->c",
      patch: { type: "custom:edge" },
    },
  ]);

  assert.equal(result.status, "unsupported");

  assert.equal(result.text, CHAIN);

  assert.deepEqual(result.edits, []);
});
