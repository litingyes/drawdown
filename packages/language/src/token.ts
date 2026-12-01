import { type SourceSpan } from "@drawdown/core";

export type TriviaKind = "whitespace" | "newline" | "comment";

export interface Trivia {
  readonly kind: TriviaKind;
  readonly text: string;
  readonly span: SourceSpan;
}

export type TokenKind = "identifier" | "string" | "number" | "punct" | "eof";

export interface Token {
  readonly kind: TokenKind;
  readonly text: string;

  /** Decoded value for string literals. */
  readonly value?: string;
  readonly span: SourceSpan;
  readonly leadingTrivia: readonly Trivia[];
}

export function tokenStartsOnNewLine(token: Token) {
  return token.leadingTrivia.some((trivia) => trivia.kind === "newline");
}

/** Comment text (including the `//` or block markers) attached before a token. */
export function leadingComments(token: Token) {
  return token.leadingTrivia
    .filter((trivia) => trivia.kind === "comment")
    .map((trivia) => trivia.text);
}
