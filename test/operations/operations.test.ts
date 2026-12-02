import test from "node:test";
import assert from "node:assert/strict";
import { compileText } from "@drawdown/compiler";
import { type SemanticDocument } from "@drawdown/core";
import {
  applyOperations,
  computeRevision,
  type Operation,
} from "@drawdown/operations";

function baseDocument(source?: string) {
  const result = compileText(
    source ??
      'graph {\n  a: service "A"\n  b: service "B"\n  a -> b: "calls"\n}\n',
    { path: "test.draw" },
  );

  assert.equal(result.state.status, "valid");

  if (result.state.status !== "valid") throw new Error("unreachable");

  return result.state.document;
}

function apply(document: SemanticDocument, operations: Operation[]) {
  return applyOperations(document, operations);
}

void test("adding an element changes the document and the revision", () => {
  const document = baseDocument();
  const before = computeRevision(document);

  const result = apply(document, [
    {
      op: "addElement",
      element: { id: "c", type: "graph:service", name: "C" },
    },
  ]);

  assert.equal(result.status, "applied");

  assert.ok(result.document.models["main"]?.elements["c"]);

  assert.notEqual(result.revision, before);
});

void test("updating an element only changes the patched fields", () => {
  const document = baseDocument();

  const result = apply(document, [
    { op: "updateElement", id: "a", patch: { name: "A2" } },
  ]);

  assert.equal(result.status, "applied");

  const element = result.document.models["main"]?.elements["a"];

  assert.equal(element?.name, "A2");

  assert.equal(element?.type, "graph:service");
});

void test("removing an element also removes its relationships", () => {
  const document = baseDocument();
  const result = apply(document, [{ op: "removeElement", id: "a" }]);

  assert.equal(result.status, "applied");

  assert.equal(result.document.models["main"]?.elements["a"], undefined);

  assert.equal(
    Object.keys(result.document.models["main"]?.relationships ?? {}).length,
    0,
  );
});

void test("removing a container with children requires force", () => {
  const document = baseDocument(
    'graph {\n  g: group "G" {\n    a: service "A"\n  }\n}\n',
  );

  const refused = apply(document, [{ op: "removeElement", id: "g" }]);

  assert.equal(refused.status, "invalid");

  assert.equal(refused.diagnostics[0]?.code, "E_ELEMENT_IN_USE");

  const forced = apply(document, [
    { op: "removeElement", id: "g", force: true },
  ]);

  assert.equal(forced.status, "applied");

  assert.equal(forced.document.models["main"]?.elements["g"], undefined);

  assert.equal(
    forced.document.models["main"]?.elements["g.a"]?.parent,
    undefined,
  );
});

void test("a stale base revision is a conflict and leaves the document alone", () => {
  const document = baseDocument();

  const result = applyOperations(
    document,
    [{ op: "addElement", element: { id: "c" } }],
    { baseRevision: "not-the-current-revision" },
  );

  assert.equal(result.status, "conflict");

  assert.equal(result.diagnostics[0]?.code, "E_REVISION_CONFLICT");

  assert.equal(computeRevision(result.document), computeRevision(document));
});

void test("the current base revision is accepted", () => {
  const document = baseDocument();

  const result = applyOperations(
    document,
    [{ op: "addElement", element: { id: "c" } }],
    { baseRevision: computeRevision(document) },
  );

  assert.equal(result.status, "applied");
});

void test("removing a relationship removes the annotations it carried", () => {
  const document = baseDocument(
    'graph {\n  a: service "A"\n  b: service "B"\n  r = a -> b: "calls" @note("edge")\n}\n',
  );

  assert.equal(document.annotations?.length, 1);

  const result = apply(document, [{ op: "removeRelationship", id: "r" }]);

  assert.equal(result.status, "applied");

  assert.equal(result.document.annotations, undefined);
});

void test("removing an element removes annotations of cascaded relationships", () => {
  const document = baseDocument(
    'graph {\n  a: service "A" @note("a")\n  b: service "B" @note("b")\n  r = a -> b: "calls" @note("edge")\n}\n',
  );

  assert.equal(document.annotations?.length, 3);

  const result = apply(document, [{ op: "removeElement", id: "a" }]);

  assert.equal(result.status, "applied");

  assert.deepEqual(
    result.document.annotations?.map((annotation) => annotation.body?.value),
    ["b"],
  );
});

void test("annotations target existing elements", () => {
  const document = baseDocument();

  const result = apply(document, [
    { op: "annotate", annotation: { text: "reviewed", targetIds: ["a"] } },
  ]);

  assert.equal(result.status, "applied");

  assert.equal(result.document.annotations?.length, 1);

  assert.equal(result.document.annotations?.[0]?.body?.value, "reviewed");
});

void test("moving a container under its own child is rejected", () => {
  const document = baseDocument(
    'graph {\n  g: group "G" {\n    a: service "A"\n  }\n}\n',
  );

  const result = apply(document, [
    { op: "moveElement", id: "g", parentId: "g.a" },
  ]);

  assert.equal(result.status, "invalid");

  assert.equal(result.diagnostics[0]?.code, "E_CONTAINMENT_CYCLE");
});

void test("transactions apply every operation", () => {
  const document = baseDocument();

  const result = apply(document, [
    {
      op: "transaction",
      operations: [
        { op: "addElement", element: { id: "x" } },
        { op: "addElement", element: { id: "y" } },
      ],
    },
  ]);

  assert.equal(result.status, "applied");

  assert.ok(result.document.models["main"]?.elements["x"]);

  assert.ok(result.document.models["main"]?.elements["y"]);
});

void test("adding a relationship validates both ends", () => {
  const document = baseDocument();

  const result = apply(document, [
    {
      op: "addRelationship",
      relationship: {
        id: "r2",
        ends: [
          { role: "source", elementId: "a" },
          { role: "target", elementId: "b" },
        ],
      },
    },
  ]);

  assert.equal(result.status, "applied");

  assert.ok(result.document.models["main"]?.relationships["r2"]);

  const broken = apply(document, [
    {
      op: "addRelationship",
      relationship: {
        ends: [
          { role: "source", elementId: "a" },
          { role: "target", elementId: "missing" },
        ],
      },
    },
  ]);

  assert.equal(broken.status, "invalid");
});
