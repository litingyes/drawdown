import { type SourceSpan } from "@drawdown/core";
import {
  isCstNode,
  type CstNode,
  type DocumentAst,
  type Statement,
} from "@drawdown/language";

const STATEMENT_KINDS: ReadonlySet<string> = new Set([
  "node",
  "group",
  "edge",
  "chain",
  "view",
  "theme",
  "import",
]);

export interface StatementSite {
  readonly node: CstNode;
  readonly block: CstNode;
  readonly statement?: Statement;
}

export interface SyntaxIndex {
  readonly graphBlock?: CstNode;
  readonly statements: ReadonlyMap<string, StatementSite>;
}

export function statementKey(span: SourceSpan) {
  return `${span.start}:${span.end}`;
}

/**
 * Index every statement by its span so a source-map location can be turned
 * back into the CST node, its parent block and the original AST statement.
 */
export function buildSyntaxIndex(document: DocumentAst, root: CstNode) {
  const astStatements = new Map<string, Statement>();

  collectAst(document.graph?.body ?? [], astStatements);

  const sites = new Map<string, { node: CstNode; block: CstNode }>();
  const graph = findChild(root, "graph");
  const graphBlock = graph ? findChild(graph, "block") : undefined;

  if (graphBlock) collectBlock(graphBlock, sites);

  const statements = new Map<string, StatementSite>();

  for (const [key, site] of sites) {
    statements.set(key, {
      node: site.node,
      block: site.block,
      ...(astStatements.has(key) ? { statement: astStatements.get(key)! } : {}),
    });
  }

  return {
    ...(graphBlock ? { graphBlock } : {}),
    statements,
  } satisfies SyntaxIndex;
}

export function statementSite(
  index: SyntaxIndex,
  span: SourceSpan | undefined,
) {
  return span === undefined
    ? undefined
    : index.statements.get(statementKey(span));
}

function collectAst(
  statements: readonly Statement[],
  target: Map<string, Statement>,
) {
  for (const statement of statements) {
    target.set(statementKey(statement.span), statement);

    if (statement.kind === "group") {
      collectAst(statement.body, target);
    }
  }
}

function collectBlock(
  block: CstNode,
  target: Map<string, { node: CstNode; block: CstNode }>,
) {
  for (const child of block.children) {
    if (!isCstNode(child) || !STATEMENT_KINDS.has(child.kind)) continue;

    target.set(statementKey(child.span), { node: child, block });

    if (child.kind === "group") {
      const nested = findChild(child, "block");

      if (nested) collectBlock(nested, target);
    }
  }
}

function findChild(node: CstNode, kind: CstNode["kind"]) {
  return node.children.find(
    (child): child is CstNode => isCstNode(child) && child.kind === kind,
  );
}
