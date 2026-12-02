import {
  type ChainLink,
  type EdgeDeclaration,
  type GroupDeclaration,
  type ImportDeclaration,
  type MetaClause,
  type NodeDeclaration,
  type PropertyBlock,
  type QualifiedName,
  type Statement,
  type ThemeDeclaration,
  type ViewDeclaration,
} from "./ast.ts";
import { type SourceSpan } from "@drawdown/core";

export function shiftStatement(statement: Statement, delta: number): Statement {
  if (delta === 0) return statement;

  switch (statement.kind) {
    case "node":
      return shiftNode(statement, delta);
    case "group":
      return shiftGroup(statement, delta);
    case "edge":
      return shiftEdge(statement, delta);
    case "chain":
      return {
        ...statement,
        span: shiftSpan(statement.span, delta),
        from: shiftName(statement.from, delta),
        links: statement.links.map((link) => shiftLink(link, delta)),
      };
    case "view":
      return shiftView(statement, delta);
    case "theme":
      return shiftTheme(statement, delta);
    case "import":
      return shiftImport(statement, delta);
    default:
      throw new Error("unreachable statement kind");
  }
}

function shiftNode(statement: NodeDeclaration, delta: number) {
  return {
    ...statement,
    span: shiftSpan(statement.span, delta),
    metadata: shiftMetadata(statement.metadata, delta),
    ...(statement.properties === undefined
      ? {}
      : { properties: shiftPropertyBlock(statement.properties, delta) }),
  };
}

function shiftGroup(
  statement: GroupDeclaration,
  delta: number,
): GroupDeclaration {
  return {
    ...statement,
    span: shiftSpan(statement.span, delta),
    metadata: shiftMetadata(statement.metadata, delta),
    body: statement.body.map((child) => shiftStatement(child, delta)),
  };
}

function shiftEdge(statement: EdgeDeclaration, delta: number) {
  return {
    ...statement,
    span: shiftSpan(statement.span, delta),
    from: shiftName(statement.from, delta),
    to: shiftName(statement.to, delta),
    metadata: shiftMetadata(statement.metadata, delta),
    ...(statement.properties === undefined
      ? {}
      : { properties: shiftPropertyBlock(statement.properties, delta) }),
  };
}

function shiftView(statement: ViewDeclaration, delta: number) {
  return {
    ...statement,
    span: shiftSpan(statement.span, delta),
    properties: shiftPropertyBlock(statement.properties, delta),
  };
}

function shiftTheme(statement: ThemeDeclaration, delta: number) {
  return {
    ...statement,
    span: shiftSpan(statement.span, delta),
    properties: shiftPropertyBlock(statement.properties, delta),
  };
}

function shiftImport(statement: ImportDeclaration, delta: number) {
  return { ...statement, span: shiftSpan(statement.span, delta) };
}

function shiftLink(link: ChainLink, delta: number) {
  return {
    ...link,
    span: shiftSpan(link.span, delta),
    to: shiftName(link.to, delta),
  };
}

function shiftName(name: QualifiedName, delta: number) {
  return { ...name, span: shiftSpan(name.span, delta) };
}

function shiftMetadata(metadata: readonly MetaClause[], delta: number) {
  return metadata.map((meta) => ({
    ...meta,
    span: shiftSpan(meta.span, delta),
  }));
}

function shiftPropertyBlock(
  block: PropertyBlock,
  delta: number,
): PropertyBlock {
  return {
    span: shiftSpan(block.span, delta),
    entries: block.entries.map((entry) => ({
      ...entry,
      span: shiftSpan(entry.span, delta),
    })),
  };
}

function shiftSpan(span: SourceSpan, delta: number) {
  return { start: span.start + delta, end: span.end + delta };
}
