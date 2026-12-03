import test from "node:test";
import assert from "node:assert/strict";
import { compileText } from "@drawdown/compiler";
import { computeRevision, type Operation } from "@drawdown/operations";
import { applyOperationsToText, applyTextEdits } from "@drawdown/patch";
import {
  builtinVocabularies,
  createRegistry,
  type Vocabulary,
} from "@drawdown/schema";

function compiled(text: string) {
  const result = compileText(text, { path: "test.draw" });

  assert.equal(
    result.state.status,
    "valid",
    result.state.diagnostics.map((diagnostic) => diagnostic.message).join("; "),
  );

  if (result.state.status !== "valid") throw new Error("unreachable");

  return { result, document: result.state.document };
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
  assert.equal(applyTextEdits(source, result.edits), result.text);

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

void test("qualified traits project to text and recompile", () => {
  const vocabulary: Vocabulary = {
    prefix: "demo",
    types: [
      {
        id: "demo:task",
        vocabulary: "demo",
        capabilities: ["connectable", "labelable", "annotation-target"],
      },
    ],
    traits: [{ id: "demo:audited", vocabulary: "demo" }],
  };

  const registry = createRegistry([...builtinVocabularies(), vocabulary]);
  const source = 'graph "G" {\n  t: demo.task "Task"\n}\n';

  const result = applyOperationsToText(
    source,
    [{ op: "updateElement", id: "t", patch: { traits: ["demo:audited"] } }],
    { path: "test.draw", registry },
  );

  assert.equal(result.status, "applied");

  assert.match(result.text, /with demo\.audited/);

  const recompiled = compileText(result.text, { path: "test.draw", registry });

  assert.equal(recompiled.state.status, "valid");
});

void test("updating an element rewrites only its statement", () => {
  const source = 'graph {\n  a: service "A"\n  b: service "B"\n}\n';
  const before = compiled(source);
  const location = before.result.locations.get("a");

  assert.ok(location);

  const result = patch(source, [
    { op: "updateElement", id: "a", patch: { name: "A2" } },
  ]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /a: service "A2"/);

  assert.equal(result.edits.length, 1);

  const edit = result.edits[0];

  assert.ok(edit);

  assert.ok(edit.start >= location.span.start);

  assert.ok(edit.end <= location.span.end);

  assertOnlyEditsChanged(source, result);

  assert.equal(
    result.revision,
    computeRevision(compiled(result.text).document),
  );
});

void test("adding an element appends a declaration to the graph", () => {
  const source = "graph {\n}\n";

  const result = patch(source, [
    {
      op: "addElement",
      element: { id: "c", type: "graph:service", name: "C" },
    },
  ]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /c: service "C"/);

  const document = compiled(result.text).document;
  const element = document.models["main"]?.elements["c"];

  assert.equal(element?.type, "graph:service");

  assert.equal(element?.name, "C");

  assertOnlyEditsChanged(source, result);
});

void test("adding a relationship inserts an edge with an explicit id", () => {
  const source = 'graph {\n  a: service "A"\n  b: service "B"\n}\n';

  const result = patch(source, [
    {
      op: "addRelationship",
      relationship: {
        id: "r1",
        name: "calls",
        ends: [
          { role: "source", elementId: "a" },
          { role: "target", elementId: "b" },
        ],
      },
    },
  ]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /a -> b: "calls"/);

  assert.match(result.text, /id: "r1"/);

  const document = compiled(result.text).document;
  const relationship = document.models["main"]?.relationships["r1"];

  assert.equal(relationship?.type, "graph:directed-edge");

  assert.equal(relationship?.name, "calls");

  assertOnlyEditsChanged(source, result);
});

void test("removing a relationship deletes its statement", () => {
  const source =
    'graph {\n  a: service "A"\n  b: service "B"\n  r = a -> b: "calls" @note("x")\n}\n';

  const result = patch(source, [{ op: "removeRelationship", id: "r" }]);

  assert.equal(result.status, "applied");

  assert.doesNotMatch(result.text, /r = a -> b/);

  const document = compiled(result.text).document;

  assert.equal(document.models["main"]?.relationships["r"], undefined);

  assert.equal(document.annotations, undefined);

  assertOnlyEditsChanged(source, result);
});

void test("removing an element also removes its relationships", () => {
  const source = 'graph {\n  a: service "A"\n  b: service "B"\n  a -> b\n}\n';
  const result = patch(source, [{ op: "removeElement", id: "a" }]);

  assert.equal(result.status, "applied");

  const document = compiled(result.text).document;

  assert.equal(document.models["main"]?.elements["a"], undefined);

  assert.equal(
    Object.keys(document.models["main"]?.relationships ?? {}).length,
    0,
  );
});

void test("removing a relationship drops implicit elements it alone used", () => {
  const source = 'graph {\n  a: service "A"\n  a -> b\n}\n';
  const result = patch(source, [{ op: "removeRelationship", id: "~e:a->b" }]);

  assert.equal(result.status, "applied");

  assert.equal(result.document.models["main"]?.elements["b"], undefined);

  assert.equal(result.document.models["main"]?.elements["a"]?.name, "A");
});

void test("removing one parallel anonymous edge keeps the other id", () => {
  const source =
    'graph {\n  a: service "A"\n  b: service "B"\n  a -> b\n  a -> b\n}\n';

  const result = patch(source, [{ op: "removeRelationship", id: "~e:a->b" }]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /id: "~e:a->b#1"/);

  assert.equal(
    result.document.models["main"]?.relationships["~e:a->b"],
    undefined,
  );

  assert.ok(result.document.models["main"]?.relationships["~e:a->b#1"]);

  const recompiled = compiled(result.text).document;

  assert.equal(result.revision, computeRevision(recompiled));
});

void test("a group can receive a new child", () => {
  const source = 'graph {\n  g: group "G" {}\n}\n';

  const result = patch(source, [
    {
      op: "addElement",
      element: {
        id: "g.child",
        type: "graph:service",
        name: "Child",
        parentId: "g",
      },
    },
  ]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /g: group "G" \{/);

  assert.match(result.text, /child: service "Child"/);

  const document = compiled(result.text).document;

  assert.equal(
    document.models["main"]?.elements["g.child"]?.parent?.elementId,
    "g",
  );
});

void test("renaming a group changes only its label", () => {
  const source = 'graph {\n  g: group "G" {\n    a: service "A"\n  }\n}\n';

  const result = patch(source, [
    { op: "updateElement", id: "g", patch: { name: "Group" } },
  ]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /g: group "Group" \{/);

  assert.match(result.text, /a: service "A"/);
});

void test("an unsupported operation leaves the text untouched", () => {
  const source = 'graph {\n  g: group "G" {\n  }\n  h: group "H" {\n  }\n}\n';

  const result = patch(source, [{ op: "moveElement", id: "g", parentId: "h" }]);

  assert.equal(result.status, "unsupported");

  assert.equal(result.text, source);

  assert.deepEqual(result.edits, []);

  assert.equal(result.diagnostics[0]?.code, "E_PATCH_UNSUPPORTED");
});

void test("a stale base revision returns a conflict without editing", () => {
  const source = 'graph {\n  a: service "A"\n}\n';

  const result = applyOperationsToText(
    source,
    [{ op: "updateElement", id: "a", patch: { name: "B" } }],
    { path: "test.draw", baseRevision: "stale" },
  );

  assert.equal(result.status, "conflict");

  assert.equal(result.text, source);

  assert.deepEqual(result.edits, []);

  assert.equal(result.diagnostics[0]?.code, "E_REVISION_CONFLICT");
});
