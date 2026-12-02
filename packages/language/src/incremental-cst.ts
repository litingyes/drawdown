import { type Statement } from "./ast.ts";
import { type ParseResult } from "./parser.ts";
import {
  isCstNode,
  tokensOf,
  type CstElement,
  type CstKind,
  type CstNode,
} from "./cst.ts";
import { type Token } from "./token.ts";

export interface GraphBlockInfo {
  readonly graph: CstNode;
  readonly block: CstNode;
  readonly open: Token;
  readonly close: Token;
  readonly closeChildIndex: number;
}

export interface TopLevelUnit {
  readonly statement: Statement;
  readonly cst: CstNode;
  readonly elementStart: number;
  readonly elementEnd: number;
  readonly textStart: number;
  readonly textEnd: number;
  readonly tokenStart: number;
  readonly tokenEnd: number;
}

const STATEMENT_KINDS: ReadonlySet<CstKind> = new Set([
  "node",
  "group",
  "edge",
  "chain",
  "view",
  "theme",
  "import",
]);

interface RebaseOptions {
  readonly tokens: readonly Token[];
  readonly cursor: number;
  readonly fresh: ReadonlySet<CstElement>;
  readonly block: CstNode;
  readonly children: readonly CstElement[];
  readonly closeToken: Token;
  readonly eofToken: Token;
}

interface RebaseState {
  readonly tokens: readonly Token[];
  readonly fresh: ReadonlySet<CstElement>;
  cursor: number;
}

function rebaseDocument(root: CstNode, options: RebaseOptions) {
  if (root.kind !== "document") return null;

  const graph = findChild(root, "graph");

  if (graph === null) return null;

  const block = findChild(graph, "block");

  if (block !== options.block) return null;

  const documentChildren = [...root.children];

  if (documentChildren.length !== 2) return null;

  const documentGraph = documentChildren[0];

  if (documentGraph !== graph) return null;

  documentChildren[documentChildren.length - 1] = options.eofToken;

  const blockChildren = [...options.children];

  blockChildren[blockChildren.length - 1] = options.closeToken;

  const templateBlock: CstNode = {
    kind: "block",
    span: block.span,
    children: blockChildren,
  };

  const templateGraph: CstNode = {
    kind: "graph",
    span: graph.span,
    children: graph.children.map((child) =>
      child === block ? templateBlock : child,
    ),
  };

  const templateDocument: CstNode = {
    kind: "document",
    span: root.span,
    children: documentChildren.map((child) =>
      child === graph ? templateGraph : child,
    ),
  };

  const state: RebaseState = {
    tokens: options.tokens,
    fresh: options.fresh,
    cursor: options.cursor,
  };

  const result = rebaseElement(templateDocument, state);

  if (result === null || !isCstNode(result)) return null;

  if (state.cursor !== options.tokens.length) return null;

  return result;
}

function rebaseElement(
  element: CstElement,
  state: RebaseState,
): CstElement | null {
  if (state.fresh.has(element)) {
    if (!isCstNode(element)) {
      if (state.tokens[state.cursor] !== element) {
        return null;
      }

      state.cursor += 1;

      return element;
    }

    const next = tokenIndexAtOrAfter(state.tokens, element.span.end);

    if (next < state.cursor) return null;

    state.cursor = next;

    return element;
  }

  if (isCstNode(element)) {
    if (element.children.length === 0) return null;

    const children: CstElement[] = [];

    for (const child of element.children) {
      const next = rebaseElement(child, state);

      if (next === null) return null;

      children.push(next);
    }

    const first = children[0];
    const last = children[children.length - 1];

    if (first === undefined || last === undefined) return null;

    return {
      kind: element.kind,
      span: { start: first.span.start, end: last.span.end },
      children,
    } satisfies CstNode;
  }

  const token = state.tokens[state.cursor];

  if (token === undefined) return null;

  if (token.kind !== element.kind || token.text !== element.text) {
    return null;
  }

  if (triviaText(token) !== triviaText(element)) {
    return null;
  }

  state.cursor += 1;

  return token;
}

function tokenIndexAtOrAfter(tokens: readonly Token[], offset: number) {
  let low = 0;
  let high = tokens.length;

  while (low < high) {
    const middle = (low + high) >> 1;
    const token = tokens[middle];

    if (token === undefined || token.span.start >= offset) high = middle;
    else low = middle + 1;
  }

  return low;
}

function triviaText(token: Token) {
  let text = "";

  for (const trivia of token.leadingTrivia) text += trivia.text;

  return text;
}

function leavesOf(elements: readonly CstElement[]) {
  const result: Token[] = [];
  const stack = [...elements].toReversed();

  while (stack.length > 0) {
    const element = stack.pop()!;

    if (isCstNode(element)) {
      for (let index = element.children.length - 1; index >= 0; index -= 1) {
        stack.push(element.children[index]!);
      }
    } else {
      result.push(element);
    }
  }

  return result;
}

function findChild(node: CstNode, kind: CstKind) {
  return (
    node.children.find(
      (child): child is CstNode => isCstNode(child) && child.kind === kind,
    ) ?? null
  );
}

function findGraphBlock(root: CstNode) {
  const graph = findChild(root, "graph");

  if (graph === null) return null;

  const block = findChild(graph, "block");

  if (block === null) return null;

  const open = block.children[0];
  const close = block.children[block.children.length - 1];

  if (
    open === undefined ||
    close === undefined ||
    isCstNode(open) ||
    isCstNode(close) ||
    open.text !== "{" ||
    close.text !== "}"
  ) {
    return null;
  }

  return {
    graph,
    block,
    open,
    close,
    closeChildIndex: block.children.length - 1,
  };
}

function collectUnits(result: ParseResult) {
  if (result.diagnostics.length > 0) return null;

  const graph = result.ast.graph;

  if (graph === null) return null;

  const blockInfo = findGraphBlock(result.cst);

  if (blockInfo === null) return null;

  const closeIndex = blockInfo.closeChildIndex;
  const statementChildren: number[] = [];

  for (const [index, child] of blockInfo.block.children.entries()) {
    if (isCstNode(child) && STATEMENT_KINDS.has(child.kind)) {
      statementChildren.push(index);
    }
  }

  if (statementChildren.length !== graph.body.length) return null;

  const tokenIndex = new Map<Token, number>();

  for (const [index, token] of result.tokens.entries()) {
    tokenIndex.set(token, index);
  }

  const closeTokenIndex = tokenIndex.get(blockInfo.close);

  if (closeTokenIndex === undefined) return null;

  const units: TopLevelUnit[] = [];

  for (const [index, elementIndex] of statementChildren.entries()) {
    const node = blockInfo.block.children[elementIndex];
    const statement = graph.body[index];

    if (node === undefined || statement === undefined) return null;

    if (!isCstNode(node) || node.kind !== statement.kind) return null;

    const leaves = tokensOf(node);
    const first = leaves[0];
    const last = leaves[leaves.length - 1];

    if (first === undefined || last === undefined) return null;

    if (first.span.start !== statement.span.start) return null;

    if (last.span.end !== statement.span.end) return null;

    const tokenStart = tokenIndex.get(first);

    if (tokenStart === undefined) return null;

    const textStart = first.leadingTrivia[0]?.span.start ?? first.span.start;

    units.push({
      statement,
      cst: node,
      elementStart: elementIndex,
      elementEnd: 0,
      textStart,
      textEnd: 0,
      tokenStart,
      tokenEnd: 0,
    });
  }

  for (const [index, unit] of units.entries()) {
    const next = units[index + 1];
    const tokenEnd = next?.tokenStart ?? closeTokenIndex;

    if (tokenEnd <= unit.tokenStart) return null;

    const token = result.tokens[tokenEnd - 1];

    if (token === undefined) return null;

    const nextElement = statementChildren[index + 1];

    units[index] = {
      ...unit,
      elementEnd: nextElement ?? closeIndex,
      textEnd: token.span.end,
      tokenEnd,
    };
  }

  for (const [index, unit] of units.entries()) {
    const next = units[index + 1];

    if (next !== undefined && unit.textEnd !== next.textStart) return null;
  }

  return units;
}

export const incrementalCst = {
  findChild,
  findGraphBlock,
  collectUnits,
  rebaseDocument,
  leavesOf,
  tokenIndexAtOrAfter,
};
