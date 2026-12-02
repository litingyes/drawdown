import {
  isCstNode,
  tokensOf,
  type CstElement,
  type CstNode,
  type Token,
} from "@drawdown/language";

const NON_ELEMENT_STATEMENTS: ReadonlySet<string> = new Set([
  "view",
  "theme",
  "import",
]);

export function groupBlock(node: CstNode) {
  return findChild(node, "block");
}

export function containsNonElementStatement(block: CstNode) {
  for (const child of block.children) {
    if (!isCstNode(child)) continue;

    if (NON_ELEMENT_STATEMENTS.has(child.kind)) return true;

    if (child.kind === "group") {
      const nested = findChild(child, "block");

      if (nested && containsNonElementStatement(nested)) return true;
    }
  }

  return false;
}

export function leadingStartOf(node: CstNode) {
  const token = firstTokenOf(node);

  return token.leadingTrivia[0]?.span.start ?? token.span.start;
}

/** End offset of the `;` that follows a statement, when one is on the line. */
export function separatorEndAfter(block: CstNode, node: CstNode) {
  const index = block.children.indexOf(node);

  if (index < 0) return undefined;

  for (let cursor = index + 1; cursor < block.children.length; cursor += 1) {
    const child = block.children[cursor]!;

    if (isCstNode(child)) return undefined;

    return child.text === ";" ? child.span.end : undefined;
  }

  return undefined;
}

/** The closing `}` token of a block. */
export function closingBraceOf(block: CstNode) {
  const tokens = tokensOf(block);
  const last = tokens[tokens.length - 1];

  return last?.text === "}" ? last : undefined;
}

function findChild(node: CstNode, kind: CstNode["kind"]) {
  return node.children.find(
    (child): child is CstNode => isCstNode(child) && child.kind === kind,
  );
}

const firstTokenOf: (element: CstElement) => Token = (element) => {
  if (!isCstNode(element)) return element;

  const first = element.children[0];

  if (first === undefined) {
    throw new Error(`empty CST node \`${element.kind}\``);
  }

  return firstTokenOf(first);
};
