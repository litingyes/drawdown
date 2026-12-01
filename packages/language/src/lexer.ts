import {
  DIAGNOSTIC_CODES,
  error,
  type Diagnostic,
  type SourceFile,
  type SourceSpan,
} from "@drawdown/core";
import { type Token, type Trivia, type TriviaKind } from "./token.ts";

export interface LexResult {
  readonly tokens: readonly Token[];
  readonly diagnostics: readonly Diagnostic[];
}

const SINGLE_PUNCTUATION = new Set([
  "{",
  "}",
  "[",
  "]",
  "(",
  ")",
  ":",
  ";",
  ",",
  ".",
  "=",
  "@",
]);

function isIdentifierStart(code: number) {
  return (
    (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95
  );
}

function isIdentifierPart(code: number) {
  return isIdentifierStart(code) || (code >= 48 && code <= 57);
}

function isDigit(code: number) {
  return code >= 48 && code <= 57;
}

export function lex(file: SourceFile) {
  const text = file.text;
  const tokens: Token[] = [];
  const diagnostics: Diagnostic[] = [];
  let trivia: Trivia[] = [];
  let index = 0;

  const pushTrivia = (kind: TriviaKind, start: number, end: number) => {
    trivia.push({ kind, text: text.slice(start, end), span: { start, end } });
  };

  const pushToken = (
    kind: Token["kind"],
    start: number,
    end: number,
    value?: string,
  ) => {
    const token: Token = {
      kind,
      text: text.slice(start, end),
      span: { start, end },
      leadingTrivia: trivia,
      ...(value === undefined ? {} : { value }),
    };

    tokens.push(token);

    trivia = [];
  };

  const invalid = (
    start: number,
    end: number,
    message: string,
    code: (typeof DIAGNOSTIC_CODES)[keyof typeof DIAGNOSTIC_CODES] = DIAGNOSTIC_CODES.syntax,
  ) => {
    diagnostics.push(
      error({
        code,
        message,
        span: { start, end },
        path: file.path,
      }),
    );
  };

  while (index < text.length) {
    const code = text.charCodeAt(index);

    if (
      code === 32 ||
      code === 9 ||
      code === 11 ||
      code === 12 ||
      code === 0xfeff
    ) {
      const start = index;

      index += 1;

      while (index < text.length) {
        const next = text.charCodeAt(index);

        if (next === 32 || next === 9 || next === 11 || next === 12) index += 1;
        else break;
      }

      pushTrivia("whitespace", start, index);

      continue;
    }

    if (code === 10 || code === 13) {
      const start = index;

      index += 1;

      if (code === 13 && text.charCodeAt(index) === 10) index += 1;

      pushTrivia("newline", start, index);

      continue;
    }

    if (code === 47) {
      const next = text.charCodeAt(index + 1);

      if (next === 47) {
        const start = index;

        index += 2;

        while (index < text.length) {
          const current = text.charCodeAt(index);

          if (current === 10 || current === 13) break;

          index += 1;
        }

        pushTrivia("comment", start, index);

        continue;
      }

      if (next === 42) {
        const start = index;

        index += 2;

        let closed = false;

        while (index < text.length) {
          if (
            text.charCodeAt(index) === 42 &&
            text.charCodeAt(index + 1) === 47
          ) {
            index += 2;

            closed = true;

            break;
          }

          index += 1;
        }

        if (!closed) invalid(start, index, "unterminated block comment");

        pushTrivia("comment", start, index);

        continue;
      }
    }

    if (code === 34) {
      const start = index;

      index += 1;

      let value = "";
      let terminated = false;

      while (index < text.length) {
        const current = text.charCodeAt(index);

        if (current === 34) {
          index += 1;

          terminated = true;

          break;
        }

        if (current === 10 || current === 13) break;

        if (current === 92) {
          const escape = text.charCodeAt(index + 1);

          if (escape === 34) value += '"';
          else if (escape === 92) value += "\\";
          else if (escape === 47) value += "/";
          else if (escape === 110) value += "\n";
          else if (escape === 116) value += "\t";
          else if (escape === 114) value += "\r";
          else if (escape === 98) value += "\b";
          else if (escape === 102) value += "\f";
          else if (escape === 117) {
            const hex = text.slice(index + 2, index + 6);

            if (/^[0-9a-fA-F]{4}$/.test(hex)) {
              value += String.fromCharCode(Number.parseInt(hex, 16));

              index += 6;

              continue;
            }

            value += "\\u";

            index += 2;

            continue;
          } else {
            value += text.slice(index, index + 2);

            index += 2;

            continue;
          }

          index += 2;

          continue;
        }

        value += text[index] ?? "";

        index += 1;
      }

      if (!terminated) {
        invalid(
          start,
          index,
          "unterminated string literal",
          DIAGNOSTIC_CODES.unterminatedString,
        );
      }

      pushToken("string", start, index, value);

      continue;
    }

    if (isDigit(code) || (code === 45 && isDigit(text.charCodeAt(index + 1)))) {
      const start = index;

      if (code === 45) index += 1;

      while (index < text.length && isDigit(text.charCodeAt(index))) index += 1;

      if (text.charCodeAt(index) === 46) {
        index += 1;

        while (index < text.length && isDigit(text.charCodeAt(index)))
          index += 1;
      }

      const exponent = text.charCodeAt(index);

      if (exponent === 101 || exponent === 69) {
        const sign = text.charCodeAt(index + 1);

        if (sign === 43 || sign === 45) index += 2;
        else index += 1;

        while (index < text.length && isDigit(text.charCodeAt(index)))
          index += 1;
      }

      pushToken("number", start, index);

      continue;
    }

    if (isIdentifierStart(code)) {
      const start = index;

      index += 1;

      while (index < text.length) {
        const current = text.charCodeAt(index);

        if (isIdentifierPart(current)) {
          index += 1;

          continue;
        }

        if (current === 45) {
          const next = text.charCodeAt(index + 1);

          if (isIdentifierStart(next) || isDigit(next)) {
            index += 1;

            continue;
          }
        }

        break;
      }

      pushToken("identifier", start, index);

      continue;
    }

    const three = text.slice(index, index + 3);

    if (three === "<->") {
      pushToken("punct", index, index + 3);

      index += 3;

      continue;
    }

    const two = text.slice(index, index + 2);

    if (two === "->" || two === "<-" || two === "--") {
      pushToken("punct", index, index + 2);

      index += 2;

      continue;
    }

    if (SINGLE_PUNCTUATION.has(text[index] ?? "")) {
      pushToken("punct", index, index + 1);

      index += 1;

      continue;
    }

    const start = index;

    index += 1;

    invalid(
      start,
      index,
      `unexpected character ${JSON.stringify(text[start])}`,
    );

    pushToken("punct", start, index);
  }

  const eofSpan: SourceSpan = { start: text.length, end: text.length };

  tokens.push({
    kind: "eof",
    text: "",
    span: eofSpan,
    leadingTrivia: trivia,
  });

  return { tokens, diagnostics };
}
