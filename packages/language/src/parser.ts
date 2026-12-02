import {
  DIAGNOSTIC_CODES,
  error,
  type Diagnostic,
  type SourceFile,
  type SourceSpan,
  type Value,
} from "@drawdown/core";
import {
  type ChainLink,
  type DocumentAst,
  type EdgeOperator,
  type GraphDeclaration,
  type MetaClause,
  type PropertyEntry,
  type Statement,
} from "./ast.ts";
import { type CstElement, type CstKind, type CstNode } from "./cst.ts";
import { lex } from "./lexer.ts";
import { leadingComments, tokenStartsOnNewLine, type Token } from "./token.ts";

const RESERVED_WORDS = new Set([
  "graph",
  "group",
  "view",
  "theme",
  "import",
  "with",
  "true",
  "false",
  "null",
]);

const EDGE_OPERATORS = new Map<string, EdgeOperator>([
  ["->", "->"],
  ["<-", "<-"],
  ["<->", "<->"],
  ["--", "--"],
]);

class ParseFailure extends Error {}

export interface ParseResult {
  readonly ast: DocumentAst;
  readonly cst: CstNode;
  readonly tokens: readonly Token[];
  readonly diagnostics: readonly Diagnostic[];
}

/** A parse of a complete run of top-level statements, without a graph wrapper. */
export interface StatementSlice {
  readonly statements: readonly Statement[];
  readonly elements: readonly CstElement[];
  readonly diagnostics: readonly Diagnostic[];

  /** Number of slice tokens the parser consumed; less than the slice means recovery stopped early. */
  readonly consumed: number;
}

export function parse(file: SourceFile) {
  const lexed = lex(file);
  const parser = new Parser(file, lexed.tokens, lexed.diagnostics);
  const document = parser.parseDocument();

  return {
    ast: document.ast,
    cst: document.cst,
    tokens: lexed.tokens,
    diagnostics: parser.diagnostics,
  };
}

export function parseText(text: string, path = "<input>") {
  return parse({
    path,
    text,
    lineStarts: buildLineStarts(text),
  });
}

function buildLineStarts(text: string) {
  const starts = [0];

  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);

    if (code === 13) {
      if (text.charCodeAt(index + 1) === 10) index += 1;

      starts.push(index + 1);
    } else if (code === 10) {
      starts.push(index + 1);
    }
  }

  return starts;
}

function describeToken(token: Token) {
  if (token.kind === "eof") return "end of file";

  if (token.kind === "string") return "string";

  if (token.kind === "number") return "number";

  if (token.kind === "identifier") return `\`${token.text}\``;

  return `\`${token.text}\``;
}

class CstBuilder {
  private readonly elements: CstElement[] = [];

  mark() {
    return this.elements.length;
  }

  token(token: Token) {
    this.elements.push(token);
  }

  take(mark: number) {
    return this.elements.splice(mark);
  }

  finish(start: number, kind: CstKind) {
    const children = this.elements.splice(start);
    const first = children[0];
    const last = children[children.length - 1];

    if (first === undefined || last === undefined) {
      throw new Error(`cannot close empty CST node \`${kind}\``);
    }

    const node: CstNode = {
      kind,
      span: { start: first.span.start, end: last.span.end },
      children,
    };

    this.elements.push(node);

    return node;
  }
}

class Parser {
  readonly diagnostics: Diagnostic[];
  private readonly file: SourceFile;
  private readonly tokens: readonly Token[];
  private readonly cst = new CstBuilder();
  private index = 0;
  private lastEnd = 0;

  constructor(
    file: SourceFile,
    tokens: readonly Token[],
    diagnostics: readonly Diagnostic[],
  ) {
    this.file = file;
    this.tokens = tokens;
    this.diagnostics = [...diagnostics];
  }

  private current() {
    return this.tokens[this.index] ?? this.tokens[this.tokens.length - 1]!;
  }

  private peek(offset: number) {
    const target = Math.min(this.index + offset, this.tokens.length - 1);

    return this.tokens[target]!;
  }

  private advance() {
    const token = this.current();

    this.lastEnd = token.span.end;

    if (token.kind !== "eof") {
      this.cst.token(token);

      this.index += 1;
    }

    return token;
  }

  private atPunct(text: string) {
    const token = this.current();

    return token.kind === "punct" && token.text === text;
  }

  private atIdentifier(text?: string) {
    const token = this.current();

    if (token.kind !== "identifier") return false;

    return text === undefined || token.text === text;
  }

  private atEdgeOperator() {
    const token = this.current();

    return token.kind === "punct" && EDGE_OPERATORS.has(token.text);
  }

  private matchPunct(text: string) {
    if (!this.atPunct(text)) return false;

    this.advance();

    return true;
  }

  private expectPunct(text: string, context: string) {
    if (!this.atPunct(text)) this.fail(DIAGNOSTIC_CODES.syntax, context);

    return this.advance();
  }

  private expectIdentifier(context: string) {
    if (this.current().kind !== "identifier") {
      this.fail(DIAGNOSTIC_CODES.syntax, context);
    }

    return this.advance().text;
  }

  private expectString(context: string) {
    if (this.current().kind !== "string") {
      this.fail(DIAGNOSTIC_CODES.syntax, context);
    }

    return this.advance().value ?? "";
  }

  private fail(
    code: Diagnostic["code"],
    message: string,
    span?: SourceSpan,
  ): never {
    const token = this.current();

    this.diagnostics.push(
      error({
        code,
        message,
        span: span ?? token.span,
        path: this.file.path,
      }),
    );

    throw new ParseFailure(message);
  }

  private reservedWord(token: Token): never {
    return this.fail(
      DIAGNOSTIC_CODES.reservedWord,
      `\`${token.text}\` is a reserved word and cannot be used as a name`,
      token.span,
    );
  }

  parseStatementSlice() {
    const mark = this.cst.mark();
    const statements = this.parseStatements();

    return {
      statements,
      elements: this.cst.take(mark),
      consumed: this.index,
    };
  }

  parseDocument() {
    const mark = this.cst.mark();
    const first = this.current();
    const start = first.span.start;
    let graph: GraphDeclaration | null = null;

    if (this.atIdentifier("graph")) {
      try {
        graph = this.parseGraph();
      } catch (failure) {
        if (!(failure instanceof ParseFailure)) throw failure;

        graph = null;
      }
    } else {
      this.diagnostics.push(
        error({
          code: DIAGNOSTIC_CODES.syntax,
          message: "expected a `graph` declaration",
          span: first.span,
          path: this.file.path,
        }),
      );
    }

    if (this.current().kind !== "eof") {
      if (graph) {
        this.diagnostics.push(
          error({
            code: DIAGNOSTIC_CODES.syntax,
            message: "unexpected content after the graph declaration",
            span: this.current().span,
            path: this.file.path,
          }),
        );
      }

      while (this.current().kind !== "eof") this.advance();
    }

    this.cst.token(this.current());

    const ast = {
      kind: "document",
      span: { start, end: this.lastEnd },
      leadingComments: leadingComments(first),
      graph,
    } satisfies DocumentAst;

    return { ast, cst: this.cst.finish(mark, "document") };
  }

  private parseGraph() {
    const mark = this.cst.mark();
    const startToken = this.current();

    this.advance();

    let name: string | undefined;

    if (this.current().kind === "string") name = this.advance().value ?? "";

    const body = this.parseBlock("expected `{` after the graph declaration");

    const ast = {
      kind: "graph",
      ...(name === undefined ? {} : { name }),
      body,
      span: { start: startToken.span.start, end: this.lastEnd },
      leadingComments: leadingComments(startToken),
    } satisfies GraphDeclaration;

    this.cst.finish(mark, "graph");

    return ast;
  }

  private parseBlock(context: string) {
    const mark = this.cst.mark();
    const open = this.current();

    this.expectPunct("{", context);

    const body = this.parseStatements();

    this.closeBlock(open);

    this.cst.finish(mark, "block");

    return body;
  }

  private parseStatements() {
    const statements: Statement[] = [];

    while (!this.atPunct("}") && this.current().kind !== "eof") {
      const before = this.index;
      const mark = this.cst.mark();

      try {
        const statement = this.parseStatement();

        this.cst.finish(mark, statement.kind);

        statements.push(statement);

        this.expectStatementEnd();
      } catch (failure) {
        if (!(failure instanceof ParseFailure)) throw failure;

        this.synchronizeStatement();
      }

      if (this.index === before) this.advance();
    }

    return statements;
  }

  private expectStatementEnd() {
    if (this.matchPunct(";")) return;

    const token = this.current();

    if (token.kind === "eof" || this.atPunct("}")) return;

    if (tokenStartsOnNewLine(token)) return;

    this.fail(
      DIAGNOSTIC_CODES.syntax,
      "expected a newline or `;` between statements",
    );
  }

  private synchronizeStatement() {
    while (this.current().kind !== "eof") {
      if (this.atPunct("}")) return;

      if (this.atPunct(";")) {
        this.advance();

        return;
      }

      if (tokenStartsOnNewLine(this.current())) return;

      this.advance();
    }
  }

  private closeBlock(open: Token) {
    if (this.matchPunct("}")) return;

    this.diagnostics.push(
      error({
        code: DIAGNOSTIC_CODES.unclosedBlock,
        message: "unclosed block: expected `}`",
        span: open.span,
        path: this.file.path,
      }),
    );
  }

  private parseStatement() {
    const token = this.current();

    if (token.kind !== "identifier") {
      this.fail(
        DIAGNOSTIC_CODES.syntax,
        `expected a statement, found ${describeToken(token)}`,
      );
    }

    const next = this.peek(1);
    const nextIsColon = next.kind === "punct" && next.text === ":";

    if (token.text === "graph" && nextIsColon) this.reservedWord(token);

    if (
      (token.text === "view" ||
        token.text === "theme" ||
        token.text === "import") &&
      nextIsColon
    ) {
      this.reservedWord(token);
    }

    if (token.text === "view") return this.parseView();

    if (token.text === "theme") return this.parseTheme();

    if (token.text === "import") return this.parseImport();

    if (nextIsColon) return this.parseNodeOrGroup();

    if (next.kind === "punct" && next.text === "=")
      return this.parseNamedEdge();

    if (
      next.kind === "punct" &&
      (next.text === "." || EDGE_OPERATORS.has(next.text))
    ) {
      return this.parseEdgeOrChain();
    }

    if (RESERVED_WORDS.has(token.text)) this.reservedWord(token);

    return this.parseBareNode();
  }

  private parseBareNode() {
    const startToken = this.current();
    const alias = this.advance().text;

    return {
      kind: "node",
      alias,
      traits: [],
      metadata: [],
      span: { start: startToken.span.start, end: this.lastEnd },
      leadingComments: leadingComments(startToken),
    } satisfies Statement;
  }

  private parseNodeOrGroup() {
    const startToken = this.current();

    if (RESERVED_WORDS.has(startToken.text)) this.reservedWord(startToken);

    const alias = this.advance().text;

    this.expectPunct(":", "expected `:` after the name");

    if (this.atIdentifier("group")) {
      return this.parseGroupAfterAlias(startToken, alias);
    }

    let type: string | undefined;

    if (this.current().kind === "identifier" && !this.atIdentifier("with")) {
      type = this.parseQualifiedName().parts.join(".");
    }

    let label: string | undefined;

    if (this.current().kind === "string") label = this.advance().value ?? "";

    const traits = this.parseTraitClause();
    const metadata = this.parseMetadata();

    const properties = this.atPunct("{")
      ? this.parsePropertyBlock()
      : undefined;

    return {
      kind: "node",
      alias,
      ...(type === undefined ? {} : { type }),
      ...(label === undefined ? {} : { label }),
      traits,
      metadata,
      ...(properties === undefined ? {} : { properties }),
      span: { start: startToken.span.start, end: this.lastEnd },
      leadingComments: leadingComments(startToken),
    } satisfies Statement;
  }

  private parseGroupAfterAlias(startToken: Token, alias: string) {
    this.advance();

    let label: string | undefined;

    if (this.current().kind === "string") label = this.advance().value ?? "";

    const metadata = this.parseMetadata();
    const body = this.parseBlock("expected `{` to open the group body");

    return {
      kind: "group",
      alias,
      ...(label === undefined ? {} : { label }),
      metadata,
      body,
      span: { start: startToken.span.start, end: this.lastEnd },
      leadingComments: leadingComments(startToken),
    } satisfies Statement;
  }

  private parseView() {
    const startToken = this.current();

    this.advance();

    const name = this.expectString("expected a view name after `view`");
    const properties = this.parsePropertyBlock();

    return {
      kind: "view",
      name,
      properties,
      span: { start: startToken.span.start, end: this.lastEnd },
      leadingComments: leadingComments(startToken),
    } satisfies Statement;
  }

  private parseTheme() {
    const startToken = this.current();

    this.advance();

    const name = this.expectString("expected a theme name after `theme`");
    const properties = this.parsePropertyBlock();

    return {
      kind: "theme",
      name,
      properties,
      span: { start: startToken.span.start, end: this.lastEnd },
      leadingComments: leadingComments(startToken),
    } satisfies Statement;
  }

  private parseImport() {
    const startToken = this.current();

    this.advance();

    const specifier = this.expectString(
      "expected a quoted module path after `import`",
    );

    return {
      kind: "import",
      specifier,
      span: { start: startToken.span.start, end: this.lastEnd },
      leadingComments: leadingComments(startToken),
    } satisfies Statement;
  }

  private parseNamedEdge() {
    const startToken = this.current();

    if (RESERVED_WORDS.has(startToken.text)) this.reservedWord(startToken);

    const alias = this.advance().text;

    this.expectPunct("=", "expected `=` after the relationship name");

    const from = this.parseQualifiedName();
    const operator = this.parseEdgeOperator();
    const to = this.parseQualifiedName();

    if (this.atEdgeOperator()) {
      this.fail(
        DIAGNOSTIC_CODES.syntax,
        "a named relationship cannot be part of a chain; declare each edge separately",
      );
    }

    const rest = this.parseEdgeTail();

    return {
      kind: "edge",
      alias,
      operator,
      from,
      to,
      ...rest,
      span: { start: startToken.span.start, end: this.lastEnd },
      leadingComments: leadingComments(startToken),
    } satisfies Statement;
  }

  private parseEdgeOrChain() {
    const startToken = this.current();
    const from = this.parseQualifiedName();
    const firstLinkMark = this.cst.mark();
    const operator = this.parseEdgeOperator();
    const to = this.parseQualifiedName();

    if (!this.atEdgeOperator()) {
      const rest = this.parseEdgeTail();

      return {
        kind: "edge",
        operator,
        from,
        to,
        ...rest,
        span: { start: startToken.span.start, end: this.lastEnd },
        leadingComments: leadingComments(startToken),
      } satisfies Statement;
    }

    this.cst.finish(firstLinkMark, "chainLink");

    const links: ChainLink[] = [{ operator, to, span: to.span }];

    while (this.atEdgeOperator()) {
      const linkMark = this.cst.mark();
      const operatorToken = this.advance();
      const target = this.parseQualifiedName();
      const linkOperator = EDGE_OPERATORS.get(operatorToken.text);

      if (linkOperator === undefined) {
        return this.fail(
          DIAGNOSTIC_CODES.syntax,
          "expected an edge operator: `->`, `<-`, `<->` or `--`",
        );
      }

      this.cst.finish(linkMark, "chainLink");

      links.push({
        operator: linkOperator,
        to: target,
        span: {
          start: operatorToken.span.start,
          end: target.span.end,
        },
      });
    }

    if (this.atPunct(":")) {
      const colon = this.current();

      this.diagnostics.push(
        error({
          code: DIAGNOSTIC_CODES.chainLabel,
          message:
            "a chain cannot carry a label; write the labeled edges separately",
          span: colon.span,
          path: this.file.path,
        }),
      );

      this.advance();

      this.expectString("expected a label after `:`");
    }

    return {
      kind: "chain",
      from,
      links,
      span: { start: startToken.span.start, end: this.lastEnd },
      leadingComments: leadingComments(startToken),
    } satisfies Statement;
  }

  private parseEdgeTail() {
    let label: string | undefined;

    if (this.matchPunct(":")) {
      label = this.expectString("expected a quoted label after `:`");
    }

    const traits = this.parseTraitClause();
    const metadata = this.parseMetadata();

    const properties = this.atPunct("{")
      ? this.parsePropertyBlock()
      : undefined;

    return {
      ...(label === undefined ? {} : { label }),
      traits,
      metadata,
      ...(properties === undefined ? {} : { properties }),
    };
  }

  private parseEdgeOperator() {
    const token = this.current();

    if (token.kind !== "punct") {
      return this.fail(
        DIAGNOSTIC_CODES.syntax,
        "expected an edge operator: `->`, `<-`, `<->` or `--`",
      );
    }

    const operator = EDGE_OPERATORS.get(token.text);

    if (operator === undefined) {
      return this.fail(
        DIAGNOSTIC_CODES.syntax,
        "expected an edge operator: `->`, `<-`, `<->` or `--`",
      );
    }

    this.advance();

    return operator;
  }

  private parseQualifiedName() {
    const mark = this.cst.mark();
    const first = this.current();

    if (first.kind !== "identifier") {
      this.fail(
        DIAGNOSTIC_CODES.syntax,
        `expected a name, found ${describeToken(first)}`,
      );
    }

    this.advance();

    const parts: string[] = [first.text];
    let end = first.span.end;

    while (this.atPunct(".")) {
      this.advance();

      const part = this.current();

      if (part.kind !== "identifier") {
        this.fail(DIAGNOSTIC_CODES.syntax, "expected a name after `.`");
      }

      this.advance();

      parts.push(part.text);

      end = part.span.end;
    }

    this.cst.finish(mark, "qualifiedName");

    return { parts, span: { start: first.span.start, end } };
  }

  private parseTraitClause() {
    if (!this.atIdentifier("with")) return [];

    const mark = this.cst.mark();

    this.advance();

    const traits: string[] = [];

    traits.push(this.expectIdentifier("expected a trait name after `with`"));

    while (this.matchPunct(",")) {
      traits.push(this.expectIdentifier("expected a trait name after `,`"));
    }

    this.cst.finish(mark, "traitClause");

    return traits;
  }

  private parseMetadata() {
    const result: MetaClause[] = [];

    while (this.atPunct("@")) {
      const mark = this.cst.mark();
      const start = this.advance();
      const name = this.expectIdentifier("expected a metadata name after `@`");
      let value: Value | undefined;

      if (this.matchPunct("(")) {
        value = this.parseValue();

        this.expectPunct(")", "expected `)` after the metadata value");
      }

      result.push({
        name,
        ...(value === undefined ? {} : { value }),
        span: { start: start.span.start, end: this.lastEnd },
      });

      this.cst.finish(mark, "metaClause");
    }

    return result;
  }

  private parsePropertyBlock() {
    const mark = this.cst.mark();
    const open = this.expectPunct("{", "expected `{`");
    const entries: PropertyEntry[] = [];

    while (!this.atPunct("}") && this.current().kind !== "eof") {
      const before = this.index;
      const entryMark = this.cst.mark();

      try {
        const start = this.current();
        const key = this.expectIdentifier("expected a property name");

        this.expectPunct(":", "expected `:` after the property name");

        const value = this.parseValue();

        entries.push({
          key,
          value,
          span: { start: start.span.start, end: this.lastEnd },
        });

        this.cst.finish(entryMark, "property");

        if (this.matchPunct(",") || this.matchPunct(";")) continue;

        if (this.atPunct("}") || this.current().kind === "eof") break;

        if (tokenStartsOnNewLine(this.current())) continue;

        this.fail(
          DIAGNOSTIC_CODES.syntax,
          "expected a newline, `;` or `,` between properties",
        );
      } catch (failure) {
        if (!(failure instanceof ParseFailure)) throw failure;

        this.skipToNextLine();
      }

      if (this.index === before) this.advance();
    }

    this.closeBlock(open);

    this.cst.finish(mark, "propertyBlock");

    return {
      entries,
      span: { start: open.span.start, end: this.lastEnd },
    };
  }

  private skipToNextLine() {
    while (
      this.current().kind !== "eof" &&
      !this.atPunct("}") &&
      !tokenStartsOnNewLine(this.current())
    ) {
      this.advance();
    }
  }

  private parseValue() {
    const mark = this.cst.mark();
    const value = this.parseValueInner();

    this.cst.finish(mark, "value");

    return value;
  }

  private parseValueInner() {
    const token = this.current();

    if (token.kind === "string") {
      this.advance();

      return token.value ?? "";
    }

    if (token.kind === "number") {
      this.advance();

      const numeric = Number(token.text);

      return Number.isFinite(numeric) ? numeric : 0;
    }

    if (token.kind === "identifier") {
      if (token.text === "true") {
        this.advance();

        return true;
      }

      if (token.text === "false") {
        this.advance();

        return false;
      }

      if (token.text === "null") {
        this.advance();

        return null;
      }

      this.advance();

      return token.text;
    }

    if (this.atPunct("[")) return this.parseArrayValue();

    if (this.atPunct("{")) return this.parseObjectValue();

    return this.fail(
      DIAGNOSTIC_CODES.syntax,
      `expected a value, found ${describeToken(token)}`,
    );
  }

  private parseArrayValue() {
    const mark = this.cst.mark();

    this.expectPunct("[", "expected `[`");

    const values: Value[] = [];

    while (!this.atPunct("]") && this.current().kind !== "eof") {
      values.push(this.parseValue());

      if (this.matchPunct(",")) continue;

      if (this.atPunct("]")) break;

      this.fail(
        DIAGNOSTIC_CODES.syntax,
        "expected `,` or `]` in an array value",
      );
    }

    this.expectPunct("]", "expected `]` to close the array value");

    this.cst.finish(mark, "arrayValue");

    return values;
  }

  private parseObjectValue() {
    const mark = this.cst.mark();

    this.expectPunct("{", "expected `{`");

    const result: Record<string, Value> = {};

    while (!this.atPunct("}") && this.current().kind !== "eof") {
      const memberMark = this.cst.mark();
      const key = this.expectIdentifier("expected a property name");

      this.expectPunct(":", "expected `:` after the property name");

      result[key] = this.parseValue();

      this.cst.finish(memberMark, "property");

      if (this.matchPunct(",")) continue;

      if (this.atPunct("}")) break;

      this.fail(
        DIAGNOSTIC_CODES.syntax,
        "expected `,` or `}` in an object value",
      );
    }

    this.expectPunct("}", "expected `}` to close the object value");

    this.cst.finish(mark, "objectValue");

    return result;
  }
}

/**
 * Parse a complete run of top-level statements without a graph wrapper.
 *
 * The input tokens must start at a statement boundary and cover whole
 * statements. A synthetic EOF is appended so recovery cannot run past the
 * slice; callers must reject a result whose `consumed` count is short or whose
 * diagnostics are non-empty.
 */
export function parseStatementSlice(
  file: SourceFile,
  tokens: readonly Token[],
) {
  const last = tokens[tokens.length - 1];

  if (last === undefined) {
    return { statements: [], elements: [], diagnostics: [], consumed: 0 };
  }

  const eof: Token = {
    kind: "eof",
    text: "",
    span: { start: last.span.end, end: last.span.end },
    leadingTrivia: [],
  };

  const parser = new Parser(file, [...tokens, eof], []);
  const parsed = parser.parseStatementSlice();

  return {
    statements: parsed.statements,
    elements: parsed.elements,
    diagnostics: parser.diagnostics,
    consumed: parsed.consumed,
  };
}
