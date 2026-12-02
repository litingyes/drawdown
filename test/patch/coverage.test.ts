import test from "node:test";
import assert from "node:assert/strict";
import { compileText } from "@drawdown/compiler";
import {
  applyOperationsToText,
  applyTextEdits,
  type TextProjectionOptions,
} from "@drawdown/patch";
import { computeRevision, type Operation } from "@drawdown/operations";

function compiled(text: string) {
  const result = compileText(text, { path: "test.draw" });

  if (result.state.status !== "valid") {
    throw new Error(
      result.state.diagnostics
        .map((diagnostic) => `${diagnostic.code} ${diagnostic.message}`)
        .join("; "),
    );
  }

  return result.state.document;
}

function assertUntouched(
  source: string,
  result: ReturnType<typeof applyOperationsToText>,
) {
  assert.equal(applyTextEdits(source, result.edits), result.text);

  let sourceCursor = 0;
  let resultCursor = 0;

  for (const edit of result.edits) {
    const kept = edit.start - sourceCursor;

    assert.equal(
      result.text.slice(resultCursor, resultCursor + kept),
      source.slice(sourceCursor, edit.start),
    );

    sourceCursor = edit.end;

    resultCursor += kept + edit.newText.length;
  }

  assert.equal(result.text.slice(resultCursor), source.slice(sourceCursor));
}

function patch(
  source: string,
  operations: Operation[],
  options: TextProjectionOptions = {},
) {
  const result = applyOperationsToText(source, operations, {
    path: "test.draw",
    ...options,
  });

  if (result.status === "applied") assertUntouched(source, result);

  return result;
}

function assertAtomicUnsupported(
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

void test("operations that cannot be written as text fail atomically", () => {
  const source = 'graph {\n  a: service "A"\n  b: service "B"\n}\n';

  assertAtomicUnsupported("move", source, [
    { op: "moveElement", id: "a", parentId: null },
  ]);

  assertAtomicUnsupported("annotate", source, [
    { op: "annotate", annotation: { text: "x", targetIds: ["a"] } },
  ]);

  assertAtomicUnsupported("description", source, [
    { op: "updateElement", id: "a", patch: { description: "x" } },
  ]);

  assertAtomicUnsupported("invalid property key", "graph {\n}\n", [
    {
      op: "addElement",
      element: { id: "c", properties: { "a b": 1 } },
    },
  ]);

  assertAtomicUnsupported("non-finite value", "graph {\n}\n", [
    {
      op: "addElement",
      element: { id: "c", properties: { n: Number.POSITIVE_INFINITY } },
    },
  ]);

  assertAtomicUnsupported("reserved id property", "graph {\n}\n", [
    {
      op: "addElement",
      element: { id: "c", properties: { id: "other" } },
    },
  ]);

  assertAtomicUnsupported("group traits", "graph {\n}\n", [
    {
      op: "addElement",
      element: { id: "g", type: "graph:group", traits: ["critical"] },
    },
  ]);

  assertAtomicUnsupported(
    "group explicit id",
    'graph {\n  g: group "G" {}\n}\n',
    [
      {
        op: "addElement",
        element: { id: "x", type: "graph:group", parentId: "g" },
      },
    ],
  );

  assertAtomicUnsupported("change to group", source, [
    { op: "updateElement", id: "a", patch: { type: "graph:group" } },
  ]);

  assertAtomicUnsupported("reversed directed ends", source, [
    {
      op: "addRelationship",
      relationship: {
        id: "r",
        ends: [
          { role: "target", elementId: "a" },
          { role: "source", elementId: "b" },
        ],
      },
    },
  ]);

  assertAtomicUnsupported(
    "chain member update",
    "graph {\n  a -> b -> c\n}\n",
    [{ op: "updateRelationship", id: "~e:a->b", patch: { name: "x" } }],
  );

  assertAtomicUnsupported(
    "partial chain removal",
    "graph {\n  a -> b -> c\n}\n",
    [{ op: "removeRelationship", id: "~e:a->b" }],
  );

  assertAtomicUnsupported(
    "force promotion",
    'graph {\n  g: group "G" {\n    a: service "A"\n  }\n}\n',
    [{ op: "removeElement", id: "g", force: true }],
  );

  assertAtomicUnsupported("implicit update", "graph {\n  a -> b\n}\n", [
    { op: "updateElement", id: "b", patch: { name: "B" } },
  ]);

  assertAtomicUnsupported(
    "undirected type change",
    "graph {\n  a\n  b\n  r = a -> b\n}\n",
    [
      {
        op: "updateRelationship",
        id: "r",
        patch: { type: "graph:undirected-edge" },
      },
    ],
  );
});

void test("invalid sources are returned unchanged", () => {
  const source = "graph {\n  a ->\n}\n";
  const result = patch(source, []);

  assert.equal(result.status, "invalid");

  assert.equal(result.text, source);

  assert.deepEqual(result.edits, []);

  assert.ok(
    result.diagnostics.some((diagnostic) => diagnostic.code === "E_SYNTAX"),
  );
});

void test("invalid operations are returned unchanged", () => {
  const source = "graph {\n  a\n}\n";

  const result = patch(source, [
    { op: "updateElement", id: "missing", patch: { name: "x" } },
  ]);

  assert.equal(result.status, "invalid");

  assert.equal(result.text, source);

  assert.equal(result.diagnostics[0]?.code, "E_INVALID_OPERATION");
});

void test("the current base revision is accepted", () => {
  const source = 'graph {\n  a: service "A"\n}\n';
  const revision = computeRevision(compiled(source));

  const result = patch(
    source,
    [{ op: "updateElement", id: "a", patch: { name: "A2" } }],
    { baseRevision: revision },
  );

  assert.equal(result.status, "applied");
});

void test("CRLF, comments and semicolons survive a local update", () => {
  const source =
    'graph {\r\n  // lead\r\n  a: service "A" ; b: service "B"\r\n  // tail\r\n}\r\n';

  const result = patch(source, [
    { op: "updateElement", id: "a", patch: { name: "A2" } },
  ]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /a: service "A2" ; b: service "B"/);

  assert.match(result.text, /\/\/ lead/);

  assert.match(result.text, /\/\/ tail/);

  assert.doesNotMatch(result.text, /(^|[^\r])\n/);

  assert.equal(applyTextEdits(source, result.edits), result.text);
});

void test("insertions work in a one-line graph", () => {
  const source = "graph { a }\n";

  const result = patch(source, [
    { op: "addElement", element: { id: "b", name: "B" } },
  ]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /b: "B"/);

  const document = compiled(result.text);
  const element = document.models["main"]?.elements["b"];

  assert.equal(element?.name, "B");
});

void test("the same patch is deterministic", () => {
  const source = 'graph {\n  a: service "A"\n  b: service "B"\n  a -> b\n}\n';

  const first = patch(source, [
    { op: "updateElement", id: "a", patch: { name: "A2" } },
  ]);

  const second = patch(source, [
    { op: "updateElement", id: "a", patch: { name: "A2" } },
  ]);

  assert.equal(first.text, second.text);

  assert.deepEqual(first.edits, second.edits);

  assert.equal(first.revision, second.revision);
});

void test("an explicit id is preserved when a statement is rewritten", () => {
  const source = 'graph {\n  a: service "A" { id: "X" }\n}\n';

  const result = patch(source, [
    { op: "updateElement", id: "X", patch: { name: "A2" } },
  ]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /id: "X"/);

  assert.equal(compiled(result.text).models["main"]?.elements["X"]?.name, "A2");
});

void test("a group can drop its label by taking the alias as its name", () => {
  const source = 'graph {\n  g: group "G" {\n    a\n  }\n}\n';

  const result = patch(source, [
    { op: "updateElement", id: "g", patch: { name: "g" } },
  ]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /g: group \{/);

  assert.match(result.text, /a/);
});

void test("removing an implicit element deletes its statements", () => {
  const source = 'graph {\n  a: service "A"\n  a -> b\n  c -> b\n}\n';
  const result = patch(source, [{ op: "removeElement", id: "b" }]);

  assert.equal(result.status, "applied");

  assert.doesNotMatch(result.text, /->/);

  assert.equal(result.document.models["main"]?.elements["b"], undefined);
});

void test("a group and its new child can be added in one transaction", () => {
  const source = 'graph {\n  b: service "B"\n}\n';

  const result = patch(source, [
    {
      op: "transaction",
      operations: [
        {
          op: "addElement",
          element: { id: "g", type: "graph:group", name: "Group" },
        },
        {
          op: "addElement",
          element: {
            id: "g.a",
            type: "graph:service",
            name: "A",
            parentId: "g",
          },
        },
        {
          op: "addRelationship",
          relationship: {
            id: "r",
            ends: [
              { role: "source", elementId: "g.a" },
              { role: "target", elementId: "b" },
            ],
          },
        },
      ],
    },
  ]);

  assert.equal(result.status, "applied");

  const model = compiled(result.text).models["main"];

  assert.equal(model?.elements["g.a"]?.parent?.elementId, "g");

  assert.ok(model?.relationships["r"]);
});

void test("updating the first of two parallel edges keeps both ids", () => {
  const source =
    'graph {\n  a: service "A"\n  b: service "B"\n  a -> b\n  a -> b\n}\n';

  const result = patch(source, [
    { op: "updateRelationship", id: "~e:a->b", patch: { name: "x" } },
  ]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /id: "~e:a->b"/);

  assert.match(result.text, /id: "~e:a->b#1"/);

  const model = compiled(result.text).models["main"];

  assert.ok(model?.relationships["~e:a->b"]);

  assert.ok(model?.relationships["~e:a->b#1"]);
});

void test("removing a whole chain removes its statement", () => {
  const source = "graph {\n  a -> b -> c\n}\n";

  const result = patch(source, [
    { op: "removeRelationship", id: "~e:a->b" },
    { op: "removeRelationship", id: "~e:b->c" },
  ]);

  assert.equal(result.status, "applied");

  assert.doesNotMatch(result.text, /->/);

  assert.equal(result.document.models["main"]?.elements["a"], undefined);
});

void test("strict mode rejects an unknown type introduced by an operation", () => {
  const source = "graph {\n}\n";

  const result = patch(
    source,
    [
      {
        op: "addElement",
        element: { id: "u", type: "unknown-thing", name: "U" },
      },
    ],
    { strict: true },
  );

  assert.equal(result.status, "invalid");

  assert.equal(result.text, source);
});

void test("element updates keep metadata annotations", () => {
  const source = 'graph {\n  a: service "A" @deprecated("use v2")\n}\n';

  const result = patch(source, [
    { op: "updateElement", id: "a", patch: { name: "A2" } },
  ]);

  assert.equal(result.status, "applied");

  assert.equal(result.document.annotations?.length, 1);

  assert.equal(result.document.annotations?.[0]?.motivation, "deprecated");

  assert.equal(result.document.annotations?.[0]?.body?.value, "use v2");
});

void test("new elements and relationships carry the normalized fields", () => {
  const source = "graph {\n  a\n  b\n}\n";

  const result = patch(source, [
    {
      op: "addElement",
      element: { id: "c", type: "service", name: "C", traits: ["critical"] },
    },
    {
      op: "addRelationship",
      relationship: {
        id: "u",
        type: "graph:undirected-edge",
        traits: ["critical"],
        ends: [
          { role: "end", elementId: "a" },
          { role: "end", elementId: "b" },
        ],
      },
    },
  ]);

  assert.equal(result.status, "applied");

  const model = compiled(result.text).models["main"];

  assert.equal(model?.elements["c"]?.type, "graph:service");

  assert.deepEqual(model?.elements["c"]?.traits, ["graph:critical"]);

  assert.deepEqual(model?.relationships["u"]?.traits, ["graph:critical"]);

  assert.match(result.text, /a -- b with critical/);
});

void test("an unnamed element takes its generated alias as its name", () => {
  const result = patch("graph {\n}\n", [
    { op: "addElement", element: { id: "c", type: "graph:service" } },
  ]);

  assert.equal(result.status, "applied");

  const model = compiled(result.text).models["main"];

  assert.equal(model?.elements["c"]?.name, "c");
});

void test("empty operations are a no-op", () => {
  const source = 'graph {\n  a: service "A"\n}\n';
  const result = patch(source, []);

  assert.equal(result.status, "applied");

  assert.equal(result.text, source);

  assert.deepEqual(result.edits, []);
});

void test("group label edits keep the group metadata", () => {
  const source = 'graph {\n  g: group "G" @note("keep") {\n    a\n  }\n}\n';

  const result = patch(source, [
    { op: "updateElement", id: "g", patch: { name: "Group" } },
  ]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /g: group "Group" @note\("keep"\)/);

  assert.equal(result.document.annotations?.[0]?.body?.value, "keep");
});

void test("stabilizing a chain link is rejected", () => {
  const source = "graph {\n  a\n  b\n  c\n  b -> c\n  a -> b -> c\n}\n";
  const result = patch(source, [{ op: "removeRelationship", id: "~e:b->c" }]);

  assert.equal(result.status, "unsupported");

  assert.equal(result.text, source);

  assert.match(result.diagnostics[0]?.message ?? "", /chain/);
});

void test("removing an explicit-id anonymous edge leaves siblings alone", () => {
  const source =
    'graph {\n  a\n  b\n  a -> b { id: "explicit" }\n  a -> b\n}\n';

  const result = patch(source, [{ op: "removeRelationship", id: "explicit" }]);

  assert.equal(result.status, "applied");

  assert.doesNotMatch(result.text, /id: "~e:a->b"/);

  const model = compiled(result.text).models["main"];

  assert.ok(model?.relationships["~e:a->b"]);
});

void test("adding an edge does not renumber existing anonymous edges", () => {
  const source = "graph {\n  a\n  b\n  a -> b\n  a -> b\n}\n";

  const result = patch(source, [
    {
      op: "addRelationship",
      relationship: {
        id: "third",
        ends: [
          { role: "source", elementId: "a" },
          { role: "target", elementId: "b" },
        ],
      },
    },
  ]);

  assert.equal(result.status, "applied");

  const model = compiled(result.text).models["main"];

  assert.ok(model?.relationships["~e:a->b"]);

  assert.ok(model?.relationships["~e:a->b#1"]);

  assert.ok(model?.relationships["third"]);
});

void test("removing a group with a view inside is rejected", () => {
  const source =
    'graph {\n  g: group "G" {\n    view "V" {\n      direction: right\n    }\n  }\n}\n';

  const result = patch(source, [{ op: "removeElement", id: "g" }]);

  assert.equal(result.status, "unsupported");

  assert.equal(result.text, source);

  assert.match(result.diagnostics[0]?.message ?? "", /view\/theme\/import/);
});
