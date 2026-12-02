import { type Id, type SourceSpan } from "@drawdown/core";
import { type SymbolEntry } from "./symbols.ts";

/** The syntactic form that produced an object. */
export type SourceDeclarationKind =
  | "node"
  | "group"
  | "edge"
  | "chain"
  | "implicit";

/**
 * Maps an object id back to the statement that declared it.
 *
 * `statementSpan` excludes the statement's leading trivia, so a text edit that
 * replaces only the statement can keep the comments and indentation before it.
 */
export interface SourceLocation {
  readonly id: Id;
  readonly kind: "element" | "relationship";
  readonly declarationKind: SourceDeclarationKind;
  readonly statementSpan?: SourceSpan;
  readonly span: SourceSpan;
  readonly scope: readonly string[];
  readonly alias: string;
  readonly explicitId?: string;
  readonly parentId?: Id;
  readonly chain?: {
    readonly linkIndex: number;
    readonly linkCount: number;
  };

  /** Present when the id was generated from the anonymous edge counter. */
  readonly anonymous?: {
    readonly base: string;
    readonly index: number;
  };
}

/**
 * A resolved endpoint reference. Text projection needs this to rewrite the
 * references that point at an element whose declaration moved.
 */
export interface ReferenceLocation {
  /** The endpoint's qualified name, exactly as written. */
  readonly span: SourceSpan;
  readonly targetId: Id;
  /** The edge or chain statement that owns the reference. */
  readonly statementSpan: SourceSpan;
}

interface RelationshipStatement {
  readonly kind: "edge" | "chain";
  readonly span: SourceSpan;
  readonly alias?: string;
}

export interface RelationshipLocationInput {
  readonly id: Id;
  readonly statement: RelationshipStatement;
  readonly scope: readonly string[];
  readonly explicitId?: string;
  readonly link?: {
    readonly index: number;
    readonly span: SourceSpan;
    readonly count: number;
  };
  readonly anonymous?: {
    readonly base: string;
    readonly index: number;
  };
}

export function createSourceMapBuilder() {
  const relationships: SourceLocation[] = [];
  const references: ReferenceLocation[] = [];

  return {
    recordRelationship(input: RelationshipLocationInput) {
      relationships.push({
        id: input.id,
        kind: "relationship",
        declarationKind: input.statement.kind,
        statementSpan: input.statement.span,
        span: input.link?.span ?? input.statement.span,
        scope: input.scope,
        alias: input.statement.alias ?? "",
        ...(input.explicitId === undefined
          ? {}
          : { explicitId: input.explicitId }),
        ...(input.link === undefined
          ? {}
          : {
              chain: {
                linkIndex: input.link.index,
                linkCount: input.link.count,
              },
            }),
        ...(input.anonymous === undefined
          ? {}
          : { anonymous: input.anonymous }),
      });
    },

    recordReference(input: ReferenceLocation) {
      references.push(input);
    },

    references() {
      return references;
    },

    build(entries: readonly SymbolEntry[], ignored: ReadonlySet<SymbolEntry>) {
      const locations = new Map<Id, SourceLocation>();

      for (const entry of entries) {
        if (entry.kind !== "element" || ignored.has(entry)) continue;

        const declaration = entry.declaration;

        locations.set(entry.id, {
          id: entry.id,
          kind: "element",
          declarationKind: entry.implicit
            ? "implicit"
            : (declaration?.kind ?? "implicit"),
          span: entry.span,
          scope: entry.scope.path,
          alias: entry.alias,
          ...(declaration === null ? {} : { statementSpan: declaration.span }),
          ...(entry.explicitId === undefined
            ? {}
            : { explicitId: entry.explicitId }),
          ...(entry.parent === undefined ? {} : { parentId: entry.parent.id }),
        });
      }

      for (const location of relationships) {
        locations.set(location.id, location);
      }

      return locations;
    },
  };
}

/** Allocate the next structural id for an anonymous relationship. */
export function nextAnonymousId(
  sourceId: string,
  targetId: string,
  counts: Map<string, number>,
) {
  const base = `~e:${sourceId}->${targetId}`;
  const index = counts.get(base) ?? 0;

  counts.set(base, index + 1);

  return {
    id: index === 0 ? base : `${base}#${index}`,
    base,
    index,
  };
}
