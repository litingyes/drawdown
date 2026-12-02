import { createSourceFile, type SourceFile } from "@drawdown/core";
import { type DocumentAst, type GraphDeclaration } from "./ast.ts";
import { printCst, verifyCst, type CstElement } from "./cst.ts";
import { shiftStatement } from "./incremental-ast.ts";
import { incrementalCst, type TopLevelUnit } from "./incremental-cst.ts";
import { lex } from "./lexer.ts";
import { parse, parseStatementSlice, type ParseResult } from "./parser.ts";
import { type Token } from "./token.ts";

/** A single replacement of `[start, end)` in the source text. */
export interface TextChange {
  readonly start: number;
  readonly end: number;
  readonly newText: string;
}

export type IncrementalParseMode = "incremental" | "full";

export interface IncrementalParseStats {
  readonly mode: IncrementalParseMode;
  readonly reusedStatements: number;
  readonly reparsedStatements: number;
}

export interface IncrementalParseResult extends ParseResult {
  readonly stats: IncrementalParseStats;
}

/**
 * A long-lived parser session driven by text changes.
 *
 * The session re-parses only the smallest window of top-level statements that
 * covers the edit, reuses every other statement, and falls back to a full
 * parse whenever the window cannot be proven safe.
 */
export class IncrementalParser {
  private currentSource: SourceFile;
  private currentResult: ParseResult;
  private units: readonly TopLevelUnit[] | null;

  constructor(text: string, path = "<input>") {
    this.currentSource = createSourceFile(text, path);
    this.currentResult = parse(this.currentSource);
    this.units = incrementalCst.collectUnits(this.currentResult);
  }

  get text() {
    return this.currentSource.text;
  }

  get source() {
    return this.currentSource;
  }

  get result() {
    return this.currentResult;
  }

  update(change: TextChange) {
    assertChange(this.currentSource.text, change);

    const previousText = this.currentSource.text;
    const nextText = applyChange(previousText, change);

    if (nextText === previousText) {
      return {
        ...this.currentResult,
        stats: {
          mode: "incremental",
          reusedStatements: this.units?.length ?? 0,
          reparsedStatements: 0,
        },
      } satisfies IncrementalParseResult;
    }

    const source = createSourceFile(nextText, this.currentSource.path);
    const lexed = lex(source);

    if (lexed.diagnostics.length === 0) {
      const incremental = this.tryIncremental(source, change, lexed.tokens);

      if (incremental !== null) {
        this.currentSource = source;
        this.currentResult = incremental.result;
        this.units = incremental.units;

        return {
          ...incremental.result,
          stats: incremental.stats,
        } satisfies IncrementalParseResult;
      }
    }

    const parsed = parse(source);

    this.currentSource = source;
    this.currentResult = parsed;
    this.units = incrementalCst.collectUnits(parsed);

    return {
      ...parsed,
      stats: {
        mode: "full",
        reusedStatements: 0,
        reparsedStatements: parsed.ast.graph?.body.length ?? 0,
      },
    } satisfies IncrementalParseResult;
  }

  setText(text: string) {
    if (text === this.currentSource.text)
      return this.update({
        start: 0,
        end: 0,
        newText: "",
      });

    const previous = this.currentSource.text;
    let start = 0;

    while (start < previous.length && start < text.length) {
      if (previous[start] !== text[start]) break;

      start += 1;
    }

    let previousEnd = previous.length;
    let nextEnd = text.length;

    while (previousEnd > start && nextEnd > start) {
      if (previous[previousEnd - 1] !== text[nextEnd - 1]) break;

      previousEnd -= 1;

      nextEnd -= 1;
    }

    return this.update({
      start,
      end: previousEnd,
      newText: text.slice(start, nextEnd),
    });
  }

  private tryIncremental(
    source: SourceFile,
    change: TextChange,
    tokens: readonly Token[],
  ) {
    const old = this.currentResult;
    const oldUnits = this.units;

    if (
      oldUnits === null ||
      oldUnits.length === 0 ||
      old.diagnostics.length > 0 ||
      old.ast.graph === null
    ) {
      return null;
    }

    const blockInfo = incrementalCst.findGraphBlock(old.cst);

    if (blockInfo === null) return null;

    if (
      change.start < blockInfo.open.span.end ||
      change.end > blockInfo.close.span.start
    ) {
      return null;
    }

    const affected = affectedUnits(oldUnits, change);

    if (
      affected.length === 0 &&
      change.start === change.end &&
      change.start === blockInfo.close.span.start
    ) {
      affected.push(oldUnits.length - 1);
    }

    if (affected.length === 0) return null;

    const first = Math.max(0, Math.min(...affected) - 1);
    const last = Math.min(oldUnits.length - 1, Math.max(...affected) + 1);
    const lastIsEnd = last === oldUnits.length - 1;
    const firstUnit = oldUnits[first];
    const lastUnit = oldUnits[last];

    if (firstUnit === undefined || lastUnit === undefined) {
      return null;
    }

    const windowTextStartOld = firstUnit.textStart;

    const windowTextEndOld = lastIsEnd
      ? blockInfo.close.span.start
      : lastUnit.textEnd;

    const windowElementStart = firstUnit.elementStart;

    const windowElementEnd = lastIsEnd
      ? blockInfo.closeChildIndex
      : lastUnit.elementEnd;

    const windowTextStart =
      change.start === change.end && change.start === windowTextStartOld
        ? change.start
        : mapOffset(windowTextStartOld, change);

    const windowTextEnd = mapOffset(windowTextEndOld, change);

    if (windowTextEnd < windowTextStart) return null;

    const tokenStart = incrementalCst.tokenIndexAtOrAfter(
      tokens,
      windowTextStart,
    );

    if (tokenStart > 0) {
      const previous = tokens[tokenStart - 1];

      if (previous !== undefined && previous.span.end > windowTextStart) {
        return null;
      }
    }

    let tokenEnd = tokenStart;

    while (tokenEnd < tokens.length) {
      const token = tokens[tokenEnd];

      if (token === undefined || token.span.start >= windowTextEnd) break;

      tokenEnd += 1;
    }

    const previousToken = tokens[tokenEnd - 1];

    if (previousToken === undefined || previousToken.span.end > windowTextEnd) {
      return null;
    }

    if (tokenStart === tokenEnd && windowTextStart !== windowTextEnd) {
      return null;
    }

    const closeStartNew = mapOffset(blockInfo.close.span.start, change);

    const closeTokenIndex = incrementalCst.tokenIndexAtOrAfter(
      tokens,
      closeStartNew,
    );

    const closeToken = tokens[closeTokenIndex];

    if (
      closeToken === undefined ||
      closeToken.kind !== "punct" ||
      closeToken.text !== "}"
    ) {
      return null;
    }

    if (lastIsEnd && tokenEnd !== closeTokenIndex) {
      return null;
    }

    const sliceTokens = tokens.slice(tokenStart, tokenEnd);
    const slice = parseStatementSlice(source, sliceTokens);

    if (slice.diagnostics.length > 0) return null;

    if (slice.consumed !== sliceTokens.length) return null;

    const sliceLeaves = incrementalCst.leavesOf(slice.elements);

    if (sliceLeaves.length !== sliceTokens.length) {
      return null;
    }

    for (const [index, token] of sliceLeaves.entries()) {
      if (token !== sliceTokens[index]) return null;
    }

    const lastSliceToken = sliceLeaves[sliceLeaves.length - 1];

    if (
      lastSliceToken !== undefined &&
      lastSliceToken.span.end > windowTextEnd
    ) {
      return null;
    }

    const root = incrementalCst.rebaseDocument(old.cst, {
      tokens,
      cursor: 0,
      fresh: new Set<CstElement>([
        ...slice.elements,
        closeToken,
        tokens[tokens.length - 1]!,
      ]),
      block: blockInfo.block,
      children: [
        ...blockInfo.block.children.slice(0, windowElementStart),
        ...slice.elements,
        ...blockInfo.block.children.slice(windowElementEnd),
      ],
      closeToken,
      eofToken: tokens[tokens.length - 1]!,
    });

    if (root === null) return null;

    const text = source.text;

    if (printCst(root) !== text) return null;

    if (verifyCst(root, text).length > 0) return null;

    const delta = nextTextLength(change);

    const body = [
      ...oldUnits.slice(0, first).map((unit) => unit.statement),
      ...slice.statements,
      ...oldUnits
        .slice(last + 1)
        .map((unit) => shiftStatement(unit.statement, delta)),
    ];

    const finalGraph = incrementalCst.findChild(root, "graph");

    const finalBlock =
      finalGraph === null
        ? null
        : incrementalCst.findChild(finalGraph, "block");

    if (finalGraph === null || finalBlock === null) return null;

    const oldGraph = old.ast.graph;

    if (oldGraph === null) return null;

    const graph: GraphDeclaration = {
      kind: "graph",
      ...(oldGraph.name === undefined ? {} : { name: oldGraph.name }),
      body,
      span: {
        start: oldGraph.span.start,
        end: finalBlock.span.end,
      },
      leadingComments: oldGraph.leadingComments,
    };

    const ast: DocumentAst = {
      kind: "document",
      graph,
      span: {
        start: old.ast.span.start,
        end: finalBlock.span.end,
      },
      leadingComments: old.ast.leadingComments,
    };

    const result: ParseResult = {
      ast,
      cst: root,
      tokens,
      diagnostics: [],
    };

    return {
      result,
      units: incrementalCst.collectUnits(result),
      stats: {
        mode: "incremental",
        reusedStatements: oldUnits.length - (last - first + 1),
        reparsedStatements: slice.statements.length,
      },
    } satisfies {
      result: ParseResult;
      units: readonly TopLevelUnit[] | null;
      stats: IncrementalParseStats;
    };
  }
}

function nextTextLength(change: TextChange) {
  return change.newText.length - (change.end - change.start);
}

function applyChange(text: string, change: TextChange) {
  return text.slice(0, change.start) + change.newText + text.slice(change.end);
}

function assertChange(text: string, change: TextChange) {
  if (
    change.start < 0 ||
    change.end < change.start ||
    change.end > text.length
  ) {
    throw new RangeError(
      `invalid text change [${change.start}, ${change.end}) for ${text.length} characters`,
    );
  }
}

function affectedUnits(units: readonly TopLevelUnit[], change: TextChange) {
  const result: number[] = [];

  for (const [index, unit] of units.entries()) {
    if (change.start <= unit.textEnd && change.end >= unit.textStart) {
      result.push(index);
    }
  }

  return result;
}

function mapOffset(offset: number, change: TextChange) {
  if (change.start === change.end) {
    return offset < change.start ? offset : offset + change.newText.length;
  }

  if (offset <= change.start) return offset;

  if (offset >= change.end) {
    return offset + change.newText.length - (change.end - change.start);
  }

  return change.start + Math.min(offset - change.start, change.newText.length);
}
