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

function annotationsOf(result: ReturnType<typeof patch>) {
  return (result.document.annotations ?? []).map((annotation) => ({
    id: annotation.id,
    motivation: annotation.motivation,
    value: annotation.body?.value,
    target: annotation.targets[0]?.elementId,
  }));
}

function annotate(
  source: string,
  annotation: { text?: string; motivation?: string; targetIds: string[] },
  extra: Operation[] = [],
) {
  return patch(source, [...extra, { op: "annotate", annotation }]);
}

const NODE = 'graph {\n  a: service "A"\n}\n';

void test("annotating a node appends a positional annotation", () => {
  const result = annotate(NODE, {
    text: "use v2",
    motivation: "deprecated",
    targetIds: ["a"],
  });

  assert.equal(result.status, "applied");

  assert.match(result.text, /a: service "A" @deprecated\("use v2"\)/);

  assert.deepEqual(annotationsOf(result), [
    {
      id: "~ann:a#0",
      motivation: "deprecated",
      value: "use v2",
      target: "a",
    },
  ]);

  assert.equal(result.revision, computeRevision(compiled(result.text)));

  const before = compiled(NODE);

  const applied = applyOperations(before, [
    {
      op: "annotate",
      annotation: {
        text: "use v2",
        motivation: "deprecated",
        targetIds: ["a"],
      },
    },
  ]);

  assert.equal(applied.status, "applied");

  assert.equal(
    canonicalJson(result.document),
    canonicalJson({
      ...before,
      annotations: [
        {
          id: "~ann:a#0",
          type: "core:annotation",
          targets: [{ modelId: "main", elementId: "a" }],
          body: { type: "text", value: "use v2" },
          motivation: "deprecated",
        },
      ],
    }),
  );
});

void test("annotating a group writes into its header", () => {
  const source = 'graph {\n  g: group "G" {\n    a: service "A"\n  }\n}\n';

  const result = annotate(source, {
    text: "owned by platform",
    motivation: "owner",
    targetIds: ["g"],
  });

  assert.equal(result.status, "applied");

  assert.match(result.text, /g: group "G" @owner\("owned by platform"\) \{/);

  assert.match(result.text, /a: service "A"/);

  assert.deepEqual(annotationsOf(result), [
    {
      id: "~ann:g#0",
      motivation: "owner",
      value: "owned by platform",
      target: "g",
    },
  ]);
});

void test("new annotations follow the ones already written", () => {
  const source = 'graph {\n  a: service "A" @alpha("one")\n}\n';

  const result = annotate(source, {
    text: "two",
    motivation: "beta",
    targetIds: ["a"],
  });

  assert.equal(result.status, "applied");

  assert.match(result.text, /@alpha\("one"\) @beta\("two"\)/);

  assert.deepEqual(
    annotationsOf(result).map((annotation) => annotation.id),
    ["~ann:a#0", "~ann:a#1"],
  );
});

void test("two annotations on one target keep their order", () => {
  const result = patch(NODE, [
    {
      op: "annotate",
      annotation: { text: "one", motivation: "note", targetIds: ["a"] },
    },
    {
      op: "annotate",
      annotation: { text: "two", motivation: "todo", targetIds: ["a"] },
    },
  ]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /@note\("one"\) @todo\("two"\)/);

  assert.deepEqual(
    annotationsOf(result).map((annotation) => annotation.id),
    ["~ann:a#0", "~ann:a#1"],
  );
});

void test("an annotation without text gets an empty body", () => {
  const result = annotate(NODE, { motivation: "todo", targetIds: ["a"] });

  assert.equal(result.status, "applied");

  assert.match(result.text, /@todo\(""\)/);

  assert.equal(annotationsOf(result)[0]?.value, "");
});

void test("annotation text is escaped", () => {
  const result = annotate(NODE, {
    text: 'say "hi"\nbye',
    motivation: "note",
    targetIds: ["a"],
  });

  assert.equal(result.status, "applied");

  assert.ok(result.text.includes('@note("say \\"hi\\"\\nbye")'));

  assert.equal(annotationsOf(result)[0]?.value, 'say "hi"\nbye');
});

void test("annotating an element moved in the same batch writes it once", () => {
  const source = 'graph {\n  a: service "A"\n  g: group "G" {\n  }\n}\n';

  const result = annotate(
    source,
    { text: "moved", motivation: "note", targetIds: ["a"] },
    [{ op: "moveElement", id: "a", parentId: "g" }],
  );

  assert.equal(result.status, "applied");

  assert.equal(
    result.text.match(/a: service "A" @note\("moved"\)/g)?.length,
    1,
  );

  assert.match(
    result.text,
    /g: group "G" \{\n {4}a: service "A" @note\("moved"\) \{/,
  );

  assert.match(result.text, /id: "a"/);
});

void test("annotation order follows the text after a move", () => {
  const source =
    'graph {\n  a: service "A" @note("first")\n  b: service "B" @note("second")\n  g: group "G" {\n  }\n}\n';

  const result = patch(source, [{ op: "moveElement", id: "a", parentId: "g" }]);

  assert.equal(result.status, "applied");

  assert.deepEqual(
    result.document.annotations?.map((annotation) => [
      annotation.id,
      annotation.body?.value,
    ]),
    [
      ["~ann:b#0", "second"],
      ["~ann:a#0", "first"],
    ],
  );
});

void test("annotating an element added by the same batch renders its declaration", () => {
  const result = patch("graph {\n}\n", [
    {
      op: "addElement",
      element: { id: "a", type: "graph:service", name: "A" },
    },
    {
      op: "annotate",
      annotation: { text: "new", motivation: "note", targetIds: ["a"] },
    },
  ]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /a: service "A" @note\("new"\)/);

  assert.deepEqual(annotationsOf(result), [
    { id: "~ann:a#0", motivation: "note", value: "new", target: "a" },
  ]);
});

void test("annotating a group added by the same batch writes its header", () => {
  const result = patch("graph {\n}\n", [
    { op: "addElement", element: { id: "g", type: "graph:group", name: "G" } },
    {
      op: "annotate",
      annotation: { text: "new", motivation: "note", targetIds: ["g"] },
    },
  ]);

  assert.equal(result.status, "applied");

  assert.match(result.text, /g: group "G" @note\("new"\) \{\}/);
});

void test("annotations that have no text form fail atomically", () => {
  const cases: {
    name: string;
    annotation: { text?: string; motivation?: string; targetIds: string[] };
    source?: string;
  }[] = [
    {
      name: "multiple targets",
      annotation: { text: "x", motivation: "note", targetIds: ["a", "b"] },
      source: 'graph {\n  a: service "A"\n  b: service "B"\n}\n',
    },
    {
      name: "missing motivation",
      annotation: { text: "x", targetIds: ["a"] },
    },
    {
      name: "invalid motivation",
      annotation: { text: "x", motivation: "needs review", targetIds: ["a"] },
    },
    {
      name: "reserved motivation",
      annotation: { text: "x", motivation: "group", targetIds: ["a"] },
    },
  ];

  for (const { name, annotation, source } of cases) {
    const result = patch(source ?? NODE, [{ op: "annotate", annotation }]);

    assert.equal(result.status, "unsupported", name);

    assert.equal(result.text, source ?? NODE, name);

    assert.deepEqual(result.edits, [], name);
  }

  const implicit = patch('graph {\n  a: service "A"\n  a -> b\n}\n', [
    {
      op: "annotate",
      annotation: { text: "x", motivation: "note", targetIds: ["b"] },
    },
  ]);

  assert.equal(implicit.status, "unsupported");

  assert.match(implicit.diagnostics[0]?.message ?? "", /no declaration/);
});
