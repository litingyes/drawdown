import { type SourceSpan } from "@drawdown/core";
import { type Token } from "./token.ts";

/** Concrete syntax node kinds; a success parse emits a tree rooted at `document`. */
export type CstKind =
  | "document"
  | "graph"
  | "block"
  | "node"
  | "group"
  | "edge"
  | "chain"
  | "chainLink"
  | "view"
  | "theme"
  | "import"
  | "qualifiedName"
  | "traitClause"
  | "metaClause"
  | "propertyBlock"
  | "property"
  | "value"
  | "arrayValue"
  | "objectValue";

/** A lossless syntax node over an inclusive run of token leaves. */
export interface CstNode {
  readonly kind: CstKind;
  readonly span: SourceSpan;
  readonly children: readonly CstElement[];
}

/** A CST element is either a nested node or a lexer token leaf. */
export type CstElement = CstNode | Token;

export function isCstNode(element: CstElement): element is CstNode {
  return "children" in element;
}

/**
 * All token leaves under a node, in source order.
 *
 * Trivia stay attached to their token's `leadingTrivia`, so concatenating
 * trivia and token text in this order reproduces the source.
 */
export function tokensOf(root: CstNode) {
  const tokens: Token[] = [];
  const stack: CstElement[] = [...root.children].toReversed();

  while (stack.length > 0) {
    const element = stack.pop()!;

    if (isCstNode(element)) {
      for (let index = element.children.length - 1; index >= 0; index -= 1) {
        stack.push(element.children[index]!);
      }

      continue;
    }

    tokens.push(element);
  }

  return tokens;
}

/** Rebuild the original source text, byte for byte, from a syntax tree. */
export function printCst(root: CstNode) {
  let text = "";

  for (const token of tokensOf(root)) {
    for (const trivia of token.leadingTrivia) text += trivia.text;

    text += token.text;
  }

  return text;
}

/**
 * Check the lossless invariants and return every problem found.
 *
 * Empty means the tree covers all source bytes exactly once, one EOF token
 * closes the stream, spans nest, and `printCst` reproduces `text`.
 */
export function verifyCst(root: CstNode, text: string) {
  const problems: string[] = [];
  const stack: CstNode[] = [root];

  while (stack.length > 0) {
    const node = stack.pop()!;

    if (node.span.end < node.span.start) {
      problems.push(`${node.kind}: span ends before it starts`);
    }

    for (const child of node.children) {
      if (
        child.span.start < node.span.start ||
        child.span.end > node.span.end
      ) {
        problems.push(
          `${node.kind}: child span [${child.span.start}, ${child.span.end}] escapes [${node.span.start}, ${node.span.end}]`,
        );
      }

      if (isCstNode(child)) stack.push(child);
    }
  }

  let offset = 0;
  let eofCount = 0;
  let replayed = "";

  for (const token of tokensOf(root)) {
    for (const trivia of token.leadingTrivia) {
      if (trivia.span.start !== offset) {
        problems.push(
          `trivia gap at ${offset}, next trivia starts at ${trivia.span.start}`,
        );
      }

      if (trivia.span.end < trivia.span.start) {
        problems.push("trivia span ends before it starts");
      }

      if (text.slice(trivia.span.start, trivia.span.end) !== trivia.text) {
        problems.push(`trivia text mismatch at ${trivia.span.start}`);
      }

      replayed += trivia.text;

      offset = trivia.span.end;
    }

    if (token.span.start !== offset) {
      problems.push(
        `token gap at ${offset}, token ${token.kind} starts at ${token.span.start}`,
      );
    }

    if (text.slice(token.span.start, token.span.end) !== token.text) {
      problems.push(`token text mismatch at ${token.span.start}`);
    }

    replayed += token.text;

    offset = token.span.end;

    if (token.kind === "eof") eofCount += 1;
  }

  if (offset !== text.length) {
    problems.push(`tree covers ${offset} of ${text.length} characters`);
  }

  if (eofCount !== 1) {
    problems.push(`expected exactly one EOF token, found ${eofCount}`);
  }

  if (replayed !== text) {
    problems.push("printCst does not reproduce the source text");
  }

  return problems;
}
