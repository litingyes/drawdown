import test from "node:test";
import assert from "node:assert/strict";
import { canonicalJson } from "@drawdown/core";
import { compileText } from "@drawdown/compiler";
import {
  applyOperations,
  computeRevision,
  type Operation,
} from "@drawdown/operations";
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

function assertUnsupported(
  name: string,
  source: string,
  operations: Operation[],
) {
  const result = patch(source, operations);

  assert.equal(result.status, "unsupported", name);

  assert.equal(result.text, source, name);

  assert.deepEqual(result.edits, [], name);

  assert.ok(
    result.diagnostics.some(
      (diagnostic) => diagnostic.code === "E_PATCH_UNSUPPORTED",
    ),
    `${name} should report E_PATCH_UNSUPPORTED`,
  );
}

const GROUP = 'graph {\n  a: service "A"\n  g: group "G" {\n  }\n}\n';

void test("moving a node into a group nests it with an explicit id", () => {
  const operations: Operation[] = [
    { op: "moveElement", id: "a", parentId: "g" },
  ];

  const result = patch(GROUP, operations);

  assert.equal(result.status, "applied");

  assert.match(result.text, /g: group "G" \{\n {4}a: service "A" \{/);

  assert.match(result.text, /\n {6}id: "a"\n {4}\}/);

  assert.equal(
    result.document.models["main"]?.elements["a"]?.parent?.elementId,
    "g",
  );

  assert.equal(result.revision, computeRevision(compiled(result.text)));

  assertOperationResult(GROUP, operations, result);
});

void test("moving a node back to the root keeps its identity", () => {
  const source = 'graph {\n  g: group "G" {\n    a: service "A"\n  }\n}\n';

  const operations: Operation[] = [
    { op: "moveElement", id: "g.a", parentId: null },
  ];

  const result = patch(source, operations);

  assert.equal(result.status, "applied");

  assert.match(result.text, /\n {2}a: service "A" \{\n {4}id: "g\.a"\n {2}\}/);

  assert.equal(
    result.document.models["main"]?.elements["g.a"]?.parent,
    undefined,
  );

  assertOperationResult(source, operations, result);
});

void test("moving a node rewrites exactly its declaration and its references", () => {
  const source =
    'graph {\n  a: service "A"\n  b: service "B"\n  g: group "G" {\n  }\n  a -> b\n}\n';

  const result = patch(source, [{ op: "moveElement", id: "a", parentId: "g" }]);

  assert.equal(result.status, "applied");

  assert.equal(result.edits.length, 3);

  assert.match(result.text, /g\.a -> b/);

  assert.doesNotMatch(result.text, /\n {2}a -> b/);
});

void test("chain references follow a moved element", () => {
  const source =
    'graph {\n  a: service "A"\n  b: service "B"\n  c: service "C"\n  g: group "G" {\n  }\n  a -> b -> c\n}\n';

  const result = patch(source, [{ op: "moveElement", id: "b", parentId: "g" }]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /\n {2}a -> g\.b -> c\n/);
});

void test("moving and updating an element rewrites one statement", () => {
  const source = GROUP;

  const result = patch(source, [
    { op: "moveElement", id: "a", parentId: "g" },
    { op: "updateElement", id: "a", patch: { name: "A2" } },
  ]);

  assert.equal(result.status, "applied");

  assert.equal(result.text.match(/service "A2"/g)?.length, 1);

  assert.match(result.text, /\n {4}a: service "A2" \{/);

  assertOperationResult(
    source,
    [
      { op: "moveElement", id: "a", parentId: "g" },
      { op: "updateElement", id: "a", patch: { name: "A2" } },
    ],
    result,
  );
});

void test("comments before the moved statement travel with it", () => {
  const source =
    'graph {\n  // the api\n  a: service "A"\n  g: group "G" {\n  }\n}\n';

  const result = patch(source, [{ op: "moveElement", id: "a", parentId: "g" }]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /g: group "G" \{\n {4}\/\/ the api\n {4}a:/);

  assert.doesNotMatch(result.text, /\n {2}\/\/ the api/);
});

void test("a moved element borrows a fresh alias when the target scope owns it", () => {
  const source =
    'graph {\n  api: service "Root API"\n  g: group "G" {\n    api: service "Inner API"\n  }\n  api -> g.api\n}\n';

  const result = patch(source, [
    { op: "moveElement", id: "api", parentId: "g" },
  ]);

  assert.equal(result.status, "applied");

  const element = result.document.models["main"]?.elements["api"];

  assert.equal(element?.parent?.elementId, "g");

  assert.notEqual(
    result.document.models["main"]?.elements["g.api"]?.id,
    "api",
    "the resident api keeps its identity",
  );

  assert.equal(result.document.annotations, undefined);

  assertOperationResult(
    source,
    [{ op: "moveElement", id: "api", parentId: "g" }],
    result,
  );
});

void test("moving and rewriting a relationship in one batch does not overlap", () => {
  const source =
    'graph {\n  a: service "A"\n  b: service "B"\n  g: group "G" {\n  }\n  a -> b: "uses"\n}\n';

  const result = patch(source, [
    { op: "moveElement", id: "a", parentId: "g" },
    { op: "updateRelationship", id: "~e:a->b", patch: { name: "calls" } },
  ]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /g\.a -> b: "calls"/);

  assertOperationResult(
    source,
    [
      { op: "moveElement", id: "a", parentId: "g" },
      { op: "updateRelationship", id: "~e:a->b", patch: { name: "calls" } },
    ],
    result,
  );
});

void test("moving the last child out lets its group be removed", () => {
  const source =
    'graph {\n  g: group "G" {\n    a: service "A"\n  }\n  h: group "H" {\n  }\n  g.a -> h\n}\n';

  const result = patch(source, [
    { op: "moveElement", id: "g.a", parentId: "h" },
    { op: "removeElement", id: "g" },
  ]);

  assert.equal(result.status, "applied");

  assert.doesNotMatch(result.text, /group "G"/);

  assert.match(result.text, /h\.a -> h/);
});

void test("forcing a container to be removed promotes its children with ids", () => {
  const source = 'graph {\n  g: group "G" {\n    a: service "A"\n  }\n}\n';

  const operations: Operation[] = [
    { op: "removeElement", id: "g", force: true },
  ];

  const result = patch(source, operations);

  assert.equal(result.status, "applied");

  assert.doesNotMatch(result.text, /group "G"/);

  assert.match(result.text, /\n {2}a: service "A" \{\n {4}id: "g\.a"\n {2}\}/);

  assertOperationResult(source, operations, result);
});

void test("a CRLF document keeps its line endings", () => {
  const source =
    'graph {\r\n  a: service "A"\r\n  g: group "G" {\r\n  }\r\n}\r\n';

  const result = patch(source, [{ op: "moveElement", id: "a", parentId: "g" }]);

  assert.equal(result.status, "applied");

  assert.doesNotMatch(result.text, /(^|[^\r])\n/);

  assert.equal(applyTextEdits(source, result.edits), result.text);
});

void test("a one-line graph accepts a moved statement", () => {
  const source = 'graph { a; g: group "G" {} }\n';

  const result = patch(source, [{ op: "moveElement", id: "a", parentId: "g" }]);

  assert.equal(result.status, "applied");

  assert.equal(
    compiled(result.text).models["main"]?.elements["a"]?.parent?.elementId,
    "g",
  );
});

void test("the same move projects the same text", () => {
  const operations: Operation[] = [
    { op: "moveElement", id: "a", parentId: "g" },
  ];

  const first = patch(GROUP, operations);
  const second = patch(GROUP, operations);

  assert.equal(first.text, second.text);

  assert.deepEqual(first.edits, second.edits);

  assert.equal(first.revision, second.revision);
});

void test("moves that have no text form fail atomically", () => {
  const nested =
    'graph {\n  g: group "G" {\n    h: group "H" {\n    }\n  }\n}\n';

  assertUnsupported("group", nested, [
    { op: "moveElement", id: "g.h", parentId: null },
  ]);

  assertUnsupported(
    "implicit",
    'graph {\n  a: service "A"\n  a -> b\n  g: group "G" {\n  }\n}\n',
    [{ op: "moveElement", id: "b", parentId: "g" }],
  );

  assertUnsupported(
    "non-group parent",
    'graph {\n  a: service "A"\n  b: service "B"\n}\n',
    [{ op: "moveElement", id: "a", parentId: "b" }],
  );

  assertUnsupported("added parent", 'graph {\n  a: service "A"\n}\n', [
    { op: "addElement", element: { id: "g", type: "graph:group", name: "G" } },
    { op: "moveElement", id: "a", parentId: "g" },
  ]);

  assertUnsupported("description", GROUP, [
    { op: "moveElement", id: "a", parentId: "g" },
    { op: "updateElement", id: "a", patch: { description: "x" } },
  ]);
});
