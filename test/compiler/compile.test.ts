import test from "node:test";
import assert from "node:assert/strict";
import { compileText, type CompileOptions } from "@drawdown/compiler";
import { printCst, verifyCst } from "@drawdown/language";

function compile(source: string, options: CompileOptions = {}) {
  return compileText(source, { path: "test.draw", ...options });
}

function documentOf(source: string) {
  const result = compile(source);

  assert.equal(
    result.state.status,
    "valid",
    `expected valid document, got ${result.state.status}: ${result.state.diagnostics
      .map((diagnostic) => `${diagnostic.code} ${diagnostic.message}`)
      .join("; ")}`,
  );

  if (result.state.status !== "valid") throw new Error("unreachable");

  return result.state.document;
}

void test("implicit nodes and explicit declarations produce the same IR", () => {
  const implicit = documentOf("graph {\n  a -> b\n}\n");

  const declared = documentOf(
    'graph {\n  a: node "a"\n  b: node "b"\n  a -> b\n}\n',
  );

  assert.deepEqual(implicit, declared);
});

void test("a declaration after use augments the implicit node", () => {
  const document = documentOf('graph {\n  a -> b\n  b: service "B"\n}\n');
  const model = document.models["main"]!;

  assert.equal(model.elements["b"]?.type, "graph:service");

  assert.equal(model.elements["b"]?.name, "B");
});

void test("duplicate names in one scope are errors", () => {
  const result = compile(
    'graph {\n  api: service "A"\n  api: service "B"\n}\n',
  );

  assert.equal(result.state.status, "invalid");

  assert.ok(
    result.state.diagnostics.some(
      (diagnostic) => diagnostic.code === "E_DUPLICATE_SYMBOL",
    ),
  );
});

void test("a relationship cannot reuse the id of a duplicate element alias", () => {
  const result = compile('graph {\n  api: service "A"\n  api = api -> db\n}\n');

  assert.equal(result.state.status, "invalid");

  assert.ok(
    result.state.diagnostics.some(
      (diagnostic) => diagnostic.code === "E_DUPLICATE_SYMBOL",
    ),
  );

  if (result.state.status === "invalid") {
    const model = result.state.draft.models["main"]!;

    assert.equal(model.relationships["api"], undefined);

    assert.equal(model.elements["api"]?.type, "graph:service");
  }
});

void test("unresolved references stay in the draft and are strict errors", () => {
  const draft = compile("graph {\n  a -> b.c\n}\n");

  assert.equal(draft.state.status, "incomplete");

  assert.ok(
    draft.state.diagnostics.some(
      (diagnostic) => diagnostic.code === "W_UNRESOLVED_REFERENCE",
    ),
  );

  const strict = compile("graph {\n  a -> b.c\n}\n", { strict: true });

  assert.equal(strict.state.status, "invalid");

  assert.ok(
    strict.state.diagnostics.some(
      (diagnostic) => diagnostic.code === "E_UNRESOLVED_REFERENCE",
    ),
  );
});

void test("duplicate explicit ids are errors", () => {
  const result = compile(
    'graph {\n  a: service "A" { id: "shared" }\n  b: service "B" { id: "shared" }\n}\n',
  );

  assert.equal(result.state.status, "invalid");

  assert.ok(
    result.state.diagnostics.some(
      (diagnostic) => diagnostic.code === "E_DUPLICATE_ID",
    ),
  );
});

void test("<- swaps the semantic source and target", () => {
  const document = documentOf(
    'graph {\n  a: service "A"\n  b: service "B"\n  a <- b\n}\n',
  );

  const relationship = Object.values(
    document.models["main"]!.relationships,
  )[0]!;

  assert.equal(relationship.ends[0]?.role, "source");

  assert.equal(relationship.ends[0]?.ref.elementId, "b");

  assert.equal(relationship.ends[1]?.ref.elementId, "a");
});

void test("-- and <-> choose the undirected and bidirectional types", () => {
  const document = documentOf(
    'graph {\n  a: service "A"\n  b: service "B"\n  a -- b\n  a <-> b\n}\n',
  );

  const relationships = Object.values(document.models["main"]!.relationships);

  assert.deepEqual(
    relationships.map((relationship) => relationship.type),
    ["graph:undirected-edge", "graph:bidirectional-edge"],
  );

  assert.deepEqual(
    relationships[0]?.ends.map((end) => end.role),
    ["end", "end"],
  );
});

void test("unknown types warn in draft mode and fail in strict mode", () => {
  const source = 'graph {\n  gadget: unknown-thing "Gadget"\n}\n';
  const draft = compile(source);

  assert.equal(draft.state.status, "valid");

  assert.ok(
    draft.state.diagnostics.some(
      (diagnostic) => diagnostic.code === "W_UNKNOWN_TYPE",
    ),
  );

  const strict = compile(source, { strict: true });

  assert.equal(strict.state.status, "invalid");
});

void test("traits are canonicalized against the registry", () => {
  const document = documentOf(
    'graph {\n  api: service "API" with critical\n}\n',
  );

  assert.deepEqual(document.models["main"]!.elements["api"]?.traits, [
    "graph:critical",
  ]);
});

void test("relationship traits are canonicalized against the registry", () => {
  const document = documentOf(
    'graph {\n  a: service "A"\n  b: service "B"\n  a -> b with critical\n}\n',
  );

  const relationship = Object.values(
    document.models["main"]!.relationships,
  )[0]!;

  assert.deepEqual(relationship.traits, ["graph:critical"]);
});

void test("nested declarations record their semantic parent", () => {
  const document = documentOf(
    'graph {\n  backend: group "Backend" {\n    api: service "API"\n  }\n}\n',
  );

  const model = document.models["main"]!;

  assert.equal(model.elements["backend.api"]?.parent?.elementId, "backend");

  assert.equal(model.elements["backend"]?.type, "graph:group");
});

void test("views are collected with their options", () => {
  const result = compile(
    'graph {\n  view "V" {\n    direction: right\n  }\n  a\n}\n',
  );

  assert.equal(result.state.status, "valid");

  assert.equal(result.views.length, 1);

  assert.equal(result.views[0]?.name, "V");

  assert.equal(result.views[0]?.options["direction"], "right");
});

void test("annotations are built from @ metadata", () => {
  const document = documentOf(
    'graph {\n  api: service "API" @deprecated("use v2")\n}\n',
  );

  assert.equal(document.annotations?.length, 1);

  assert.equal(document.annotations?.[0]?.motivation, "deprecated");

  assert.equal(document.annotations?.[0]?.body?.value, "use v2");
});

void test("compilation exposes a lossless syntax tree", () => {
  const source = "graph {\n  // keep\n  a -> b\n}\n";
  const result = compile(source);

  assert.equal(printCst(result.cst), source);

  assert.deepEqual(verifyCst(result.cst, source), []);
});
