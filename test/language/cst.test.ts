import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createSourceFile } from "@drawdown/core";
import {
  isCstNode,
  parse,
  printCst,
  tokensOf,
  verifyCst,
  type CstNode,
  type Statement,
} from "@drawdown/language";

const EXAMPLES = [
  "benchmark/01-simple.draw",
  "benchmark/02-complex-node.draw",
  "benchmark/03-nested.draw",
  "benchmark/04-relations.draw",
  "benchmark/05-incomplete.draw",
  "order-system.draw",
  "architecture.draw",
];

const STATEMENT_KINDS: ReadonlySet<CstNode["kind"]> = new Set([
  "node",
  "group",
  "edge",
  "chain",
  "view",
  "theme",
  "import",
]);

function readExample(relative: string) {
  return readFileSync(
    new URL(`../../examples/${relative}`, import.meta.url),
    "utf8",
  );
}

function parseText(text: string) {
  return parse(createSourceFile(text, "test.draw"));
}

function findChild(node: CstNode, kind: CstNode["kind"]) {
  return node.children.find(
    (child): child is CstNode => isCstNode(child) && child.kind === kind,
  );
}

function cstBlock(node: CstNode) {
  return findChild(node, "block");
}

function cstStatements(block: CstNode) {
  return block.children.filter(
    (child): child is CstNode =>
      isCstNode(child) && STATEMENT_KINDS.has(child.kind),
  );
}

function assertStatementSpans(
  statements: readonly Statement[],
  block: CstNode,
) {
  const nodes = cstStatements(block);

  assert.equal(nodes.length, statements.length);

  for (const [index, statement] of statements.entries()) {
    const node = nodes[index];

    assert.ok(node);

    assert.equal(node.kind, statement.kind);

    assert.deepEqual(node.span, statement.span);

    if (statement.kind !== "group") continue;

    const child = cstBlock(node);

    assert.ok(child);

    assertStatementSpans(statement.body, child);
  }
}

void test("the cst replays every example byte for byte", () => {
  for (const name of EXAMPLES) {
    const text = readExample(name);
    const result = parseText(text);

    assert.equal(printCst(result.cst), text, `${name} should replay exactly`);

    assert.deepEqual(
      verifyCst(result.cst, text),
      [],
      `${name} should satisfy the lossless invariants`,
    );

    assert.deepEqual(
      tokensOf(result.cst),
      result.tokens,
      `${name} should contain every token once`,
    );
  }
});

void test("empty, one-line and malformed input stay lossless", () => {
  const cases = [
    "",
    "   \n\t",
    "// only a comment\n",
    "\uFEFFgraph {}\r\n",
    "graph {}",
    "graph {\n  a ->\n}\n",
    'graph {\n  backend: group "B" {\n    api: service "API"',
    "graph {\n  /* open",
    'graph {\n  a: service "A\n}\n',
    'graph {\n  a -> b -> c: "x"\n}\n',
    'graph {\n  a: service "A" {\n    tags: [x,\n  }\n  b: service "B"\n}\n',
    'graph {\n  a: service "A"; b\n}\n',
  ];

  for (const text of cases) {
    const result = parseText(text);

    assert.equal(
      printCst(result.cst),
      text,
      `should replay ${JSON.stringify(text)}`,
    );

    assert.deepEqual(verifyCst(result.cst, text), []);

    assert.deepEqual(tokensOf(result.cst), result.tokens);
  }
});

void test("cst statement spans match the ast", () => {
  for (const name of EXAMPLES) {
    const text = readExample(name);
    const result = parseText(text);
    const graph = result.ast.graph;

    assert.ok(graph, name);

    const graphNode = findChild(result.cst, "graph");

    assert.ok(graphNode, name);

    const block = cstBlock(graphNode);

    assert.ok(block, name);

    assertStatementSpans(graph.body, block);
  }
});

void test("the cst exposes clauses, properties, values and chain links", () => {
  const text = [
    'graph "G" {',
    '  a: service "A" with critical @note("x") {',
    "    tags: [x, { k: v }]",
    "  }",
    "  a -> b -> c",
    '  backend: group "B" {',
    '    api: service "API"',
    "  }",
    '  view "V" { direction: right }',
    '  theme "T" {}',
    '  import "x.draw"',
    "}",
    "",
  ].join("\n");

  const result = parseText(text);
  const graph = findChild(result.cst, "graph");

  assert.ok(graph);

  const block = cstBlock(graph);

  assert.ok(block);

  const statements = cstStatements(block);

  assert.deepEqual(
    statements.map((node) => node.kind),
    ["node", "chain", "group", "view", "theme", "import"],
  );

  const node = statements[0];

  assert.ok(node);

  const nodeKinds = new Set(
    node.children.filter(isCstNode).map((child) => child.kind),
  );

  assert.ok(nodeKinds.has("qualifiedName"));

  assert.ok(nodeKinds.has("traitClause"));

  assert.ok(nodeKinds.has("metaClause"));

  assert.ok(nodeKinds.has("propertyBlock"));

  const propertyBlock = findChild(node, "propertyBlock");

  assert.ok(propertyBlock);

  const property = findChild(propertyBlock, "property");

  assert.ok(property);

  const value = findChild(property, "value");

  assert.ok(value);

  assert.ok(
    value.children.some(
      (child) => isCstNode(child) && child.kind === "arrayValue",
    ),
  );

  const chain = statements[1];

  assert.ok(chain);

  assert.equal(
    chain.children.filter(
      (child) => isCstNode(child) && child.kind === "chainLink",
    ).length,
    2,
  );

  const graphAst = result.ast.graph;

  assert.ok(graphAst);

  assertStatementSpans(graphAst.body, block);
});

void test("trivia stays attached to the token it precedes", () => {
  const text = "graph {\n  // before\n  a /* mid */ -> b // after\n}\n";
  const result = parseText(text);
  const graph = findChild(result.cst, "graph");

  assert.ok(graph);

  const block = cstBlock(graph);

  assert.ok(block);

  const edge = cstStatements(block).find((node) => node.kind === "edge");

  assert.ok(edge);

  const tokens = tokensOf(edge);
  const first = tokens[0];

  assert.ok(first);

  assert.equal(first.text, "a");

  assert.ok(
    first.leadingTrivia.some((trivia) => trivia.text.includes("// before")),
  );

  const operator = tokens.find((token) => token.text === "->");

  assert.ok(operator);

  assert.ok(
    operator.leadingTrivia.some((trivia) => trivia.text === "/* mid */"),
  );

  const blockTokens = tokensOf(block);
  const close = blockTokens[blockTokens.length - 1];

  assert.ok(close);

  assert.equal(close.text, "}");

  assert.ok(
    close.leadingTrivia.some((trivia) => trivia.text.includes("// after")),
  );

  assert.equal(printCst(result.cst), text);
});

void test("parsing the same text twice produces the same tree", () => {
  const text = readExample("order-system.draw");

  assert.deepEqual(parseText(text).cst, parseText(text).cst);
});

void test("verifyCst rejects a tree that loses source", () => {
  const root: CstNode = {
    kind: "document",
    span: { start: 0, end: 0 },
    children: [],
  };

  assert.notDeepEqual(verifyCst(root, "graph {}"), []);
});
