import { type Value } from "@drawdown/core";
import {
  type DocumentAst,
  type EdgeDeclaration,
  type MetaClause,
  type NodeDeclaration,
  type PropertyBlock,
  type QualifiedName,
  type Statement,
} from "./ast.ts";

const INDENT = "  ";

function indent(depth: number) {
  return INDENT.repeat(depth);
}

function quote(value: string) {
  return JSON.stringify(value);
}

export function formatValue(value: Value): string {
  if (value === null) return "null";

  if (typeof value === "string") return quote(value);

  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "0";

    return String(value);
  }

  if (typeof value === "boolean") return value ? "true" : "false";

  if (Array.isArray(value)) {
    return `[${value.map((item) => formatValue(item)).join(", ")}]`;
  }

  const entries = Object.entries(value);

  if (entries.length === 0) return "{}";

  return `{ ${entries
    .map(([key, item]) => `${key}: ${formatValue(item)}`)
    .join(", ")} }`;
}

function formatQualifiedName(name: QualifiedName) {
  return name.parts.join(".");
}

function formatComments(comments: readonly string[], depth: number) {
  const lines: string[] = [];

  for (const comment of comments) {
    for (const line of comment.split(/\r?\n/)) {
      lines.push(`${indent(depth)}${line.trim()}`);
    }
  }

  return lines;
}

export function formatMeta(meta: MetaClause) {
  if (meta.value === undefined) return `@${meta.name}`;

  return `@${meta.name}(${formatValue(meta.value)})`;
}

function formatPropertyEntries(block: PropertyBlock, depth: number) {
  const lines: string[] = [];

  for (const entry of block.entries) {
    lines.push(`${indent(depth)}${entry.key}: ${formatValue(entry.value)}`);
  }

  return lines;
}

function withPropertyBlock(
  head: string,
  block: PropertyBlock | undefined,
  depth: number,
) {
  if (!block || block.entries.length === 0) return [`${head} {}`];

  const lines: string[] = [`${head} {`];

  lines.push(...formatPropertyEntries(block, depth + 1));

  lines.push(`${indent(depth)}}`);

  return lines;
}

function formatNode(statement: NodeDeclaration, depth: number) {
  const hasType = statement.type !== undefined;
  const hasLabel = statement.label !== undefined;
  const hasTraits = statement.traits.length > 0;
  const hasMetadata = statement.metadata.length > 0;

  const hasProperties =
    statement.properties !== undefined &&
    statement.properties.entries.length > 0;

  const hasDetail =
    hasType || hasLabel || hasTraits || hasMetadata || hasProperties;

  let head = statement.alias;

  if (hasDetail) head += ":";

  if (hasType) head += ` ${statement.type}`;

  if (hasLabel) head += ` ${quote(statement.label ?? "")}`;

  if (hasTraits) head += ` with ${statement.traits.join(", ")}`;

  for (const meta of statement.metadata) head += ` ${formatMeta(meta)}`;

  if (hasProperties && statement.properties) {
    return withPropertyBlock(head, statement.properties, depth);
  }

  return [head];
}

function formatEdge(statement: EdgeDeclaration, depth: number) {
  let head = "";

  if (statement.alias) head += `${statement.alias} = `;

  head += `${formatQualifiedName(statement.from)} ${statement.operator} ${formatQualifiedName(statement.to)}`;

  if (statement.label !== undefined) head += `: ${quote(statement.label)}`;

  if (statement.traits.length > 0) {
    head += ` with ${statement.traits.join(", ")}`;
  }

  for (const meta of statement.metadata) head += ` ${formatMeta(meta)}`;

  if (statement.properties && statement.properties.entries.length > 0) {
    return withPropertyBlock(head, statement.properties, depth);
  }

  return [head];
}

/** Format one statement at `depth`, one string per line, without a trailing newline. */
export function formatStatement(statement: Statement, depth: number): string[] {
  const comments = formatComments(statement.leadingComments, depth);

  switch (statement.kind) {
    case "node": {
      const lines = formatNode(statement, depth);

      lines[0] = `${indent(depth)}${lines[0]}`;

      return [...comments, ...lines];
    }
    case "group": {
      const head =
        `${statement.alias}: group` +
        (statement.label === undefined ? "" : ` ${quote(statement.label)}`) +
        statement.metadata.map((meta) => ` ${formatMeta(meta)}`).join("");

      if (statement.body.length === 0) {
        return [...comments, `${indent(depth)}${head} {}`];
      }

      const lines = [...comments, `${indent(depth)}${head} {`];

      for (const child of statement.body) {
        lines.push(...formatStatement(child, depth + 1));
      }

      lines.push(`${indent(depth)}}`);

      return lines;
    }
    case "edge": {
      const lines = formatEdge(statement, depth);

      lines[0] = `${indent(depth)}${lines[0]}`;

      return [...comments, ...lines];
    }
    case "chain": {
      let head = formatQualifiedName(statement.from);

      for (const link of statement.links) {
        head += ` ${link.operator} ${formatQualifiedName(link.to)}`;
      }

      return [...comments, `${indent(depth)}${head}`];
    }
    case "view":
    case "theme": {
      const keyword = statement.kind;

      const lines = withPropertyBlock(
        `${keyword} ${quote(statement.name)}`,
        statement.properties,
        depth,
      );

      lines[0] = `${indent(depth)}${lines[0]}`;

      return [...comments, ...lines];
    }
    case "import":
      return [
        ...comments,
        `${indent(depth)}import ${quote(statement.specifier)}`,
      ];
  }

  return [];
}

export function formatDocument(ast: DocumentAst) {
  const lines: string[] = [];

  if (ast.graph) {
    lines.push(...formatComments(ast.graph.leadingComments, 0));

    const head =
      ast.graph.name === undefined ? "graph" : `graph ${quote(ast.graph.name)}`;

    if (ast.graph.body.length === 0) {
      lines.push(`${head} {}`);
    } else {
      lines.push(`${head} {`);

      for (const statement of ast.graph.body) {
        lines.push(...formatStatement(statement, 1));
      }

      lines.push("}");
    }
  }

  return `${lines.join("\n")}\n`;
}
