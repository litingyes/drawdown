import { type Value } from "@drawdown/core";
import {
  formatStatement,
  type EdgeDeclaration,
  type EdgeOperator,
  type GroupDeclaration,
  type MetaClause,
  type NodeDeclaration,
  type PropertyBlock,
  type PropertyEntry,
  type QualifiedName,
  type Statement,
} from "@drawdown/language";
import { INDENT, isIdentifier, typeRefSyntax } from "./syntax.ts";

interface NodeRenderInput {
  readonly alias: string;
  readonly type: string;
  readonly name?: string;
  readonly traits: readonly string[];
  readonly metadata: readonly MetaClause[];
  readonly properties: Readonly<Record<string, Value>>;
  readonly explicitId?: string;
  readonly leadingComments?: readonly string[];
}

export function nodeStatement(input: NodeRenderInput) {
  const type =
    input.type === "graph:node" ? undefined : typeRefSyntax(input.type);

  if (input.type !== "graph:node" && type === undefined) {
    throw new Error(`type \`${input.type}\` cannot be written as text`);
  }

  const properties = propertyBlock(input.properties, input.explicitId);

  return {
    kind: "node",
    alias: input.alias,
    ...(type === undefined ? {} : { type }),
    ...(input.name === undefined || input.name === input.alias
      ? {}
      : { label: input.name }),
    traits: input.traits.map((trait) => requireTrait(trait)),
    metadata: input.metadata,
    ...(properties === undefined ? {} : { properties }),
    span: { start: 0, end: 0 },
    leadingComments: input.leadingComments ?? [],
  } satisfies NodeDeclaration;
}

export function renderNode(input: NodeRenderInput, depth: number) {
  return format(nodeStatement(input), depth);
}

interface GroupRenderInput {
  readonly alias: string;
  readonly name?: string;
  readonly metadata: readonly MetaClause[];
  readonly body: readonly Statement[];
}

export function groupStatement(input: GroupRenderInput) {
  return {
    kind: "group",
    alias: input.alias,
    ...(input.name === undefined || input.name === input.alias
      ? {}
      : { label: input.name }),
    metadata: input.metadata,
    body: input.body,
    span: { start: 0, end: 0 },
    leadingComments: [],
  } satisfies GroupDeclaration;
}

interface EdgeRenderInput {
  readonly alias?: string;
  readonly operator: EdgeOperator;
  readonly from: string;
  readonly to: string;
  readonly name?: string;
  readonly traits: readonly string[];
  readonly metadata: readonly MetaClause[];
  readonly properties: Readonly<Record<string, Value>>;
  readonly explicitId?: string;
}

export function edgeStatement(input: EdgeRenderInput) {
  const properties = propertyBlock(input.properties, input.explicitId);

  return {
    kind: "edge",
    ...(input.alias === undefined ? {} : { alias: input.alias }),
    operator: input.operator,
    from: qualifiedName(input.from),
    to: qualifiedName(input.to),
    ...(input.name === undefined ? {} : { label: input.name }),
    traits: input.traits.map((trait) => requireTrait(trait)),
    metadata: input.metadata,
    ...(properties === undefined ? {} : { properties }),
    span: { start: 0, end: 0 },
    leadingComments: [],
  } satisfies EdgeDeclaration;
}

export function renderEdge(input: EdgeRenderInput, depth: number) {
  return format(edgeStatement(input), depth);
}

/** Remove the indentation the formatter adds to a statement's first line. */
export function stripLeadingIndent(text: string, depth: number) {
  const indent = INDENT.repeat(depth);

  return text.startsWith(indent) ? text.slice(indent.length) : text;
}

function format(statement: Statement, depth: number) {
  return formatStatement(statement, depth).join("\n");
}

function requireTrait(trait: string) {
  const syntax = typeRefSyntax(trait);

  if (syntax === undefined) {
    throw new Error(`trait \`${trait}\` cannot be written as text`);
  }

  return syntax;
}

function qualifiedName(path: string) {
  const parts = path.split(".");

  for (const part of parts) {
    if (!isIdentifier(part)) {
      throw new Error(`\`${path}\` is not a valid qualified name`);
    }
  }

  return { parts, span: { start: 0, end: 0 } } satisfies QualifiedName;
}

function propertyBlock(
  properties: Readonly<Record<string, Value>>,
  explicitId: string | undefined,
) {
  const entries: PropertyEntry[] = [];

  if (explicitId !== undefined) {
    entries.push({ key: "id", value: explicitId, span: { start: 0, end: 0 } });
  }

  for (const [key, value] of Object.entries(properties)) {
    entries.push({ key, value, span: { start: 0, end: 0 } });
  }

  if (entries.length === 0) return undefined;

  return { entries, span: { start: 0, end: 0 } } satisfies PropertyBlock;
}
