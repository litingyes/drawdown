import {
  DIAGNOSTIC_CODES,
  type Diagnostic,
  type DraftReference,
  type DraftRelationship,
  type Id,
  type SourceSpan,
} from "@drawdown/core";
import { type EdgeOperator, type QualifiedName } from "@drawdown/language";
import { extractExplicitId } from "./draft.ts";
import { propertyRecord } from "./properties.ts";
import {
  nextAnonymousId,
  type ReferenceLocation,
  type RelationshipLocationInput,
} from "./source-map.ts";
import { type EdgeSite, type SymbolEntry } from "./symbols.ts";

export interface EdgeResolution {
  readonly id: Id;
  readonly ref: DraftReference;
}

export interface EdgeServices {
  readonly edges: readonly EdgeSite[];
  readonly ignored: ReadonlySet<SymbolEntry>;
  resolveEndpoint(
    name: QualifiedName,
    scope: EdgeSite["scope"],
  ): EdgeResolution;
  report(
    severity: "error" | "warning" | "info",
    code: Diagnostic["code"],
    message: string,
    span: SourceSpan,
  ): void;
  claimAnonymousId(id: string, span: SourceSpan): boolean;
  traitOf(raw: string, span: SourceSpan): string;
  recordRelationship(input: RelationshipLocationInput): void;
  recordReference(input: ReferenceLocation): void;
}

export function resolveEdges(services: EdgeServices) {
  const { edges, ignored } = services;

  const relationships: Record<Id, DraftRelationship> = {};
  const anonymousCounts = new Map<string, number>();

  const push = (relationship: DraftRelationship, span: SourceSpan) => {
    if (relationships[relationship.id]) {
      services.report(
        "error",
        DIAGNOSTIC_CODES.duplicateId,
        `duplicate relationship id \`${relationship.id}\``,
        span,
      );

      return false;
    }

    relationships[relationship.id] = relationship;

    return true;
  };

  for (const site of edges) {
    const statement = site.statement;

    const recordReference = (
      name: QualifiedName,
      resolution: EdgeResolution,
    ) => {
      if (resolution.ref.status !== "resolved") return;

      services.recordReference({
        span: name.span,
        targetId: resolution.id,
        statementSpan: statement.span,
      });
    };

    if (statement.kind === "edge") {
      const symbol = statement.alias
        ? site.scope.symbols.get(statement.alias)
        : undefined;

      if (statement.alias && (!symbol || symbol.kind !== "relationship")) {
        continue;
      }

      if (symbol && ignored.has(symbol)) continue;

      const source = services.resolveEndpoint(statement.from, site.scope);
      const target = services.resolveEndpoint(statement.to, site.scope);

      recordReference(statement.from, source);

      recordReference(statement.to, target);

      const properties = propertyRecord(statement.properties);
      const explicit = extractExplicitId(properties);
      let id: string;
      let anonymous: { id: string; base: string; index: number } | undefined;

      if (symbol) {
        id = symbol.id;
      } else if (explicit.id) {
        id = explicit.id;

        if (!services.claimAnonymousId(id, statement.span)) continue;
      } else {
        anonymous = nextAnonymousId(source.id, target.id, anonymousCounts);

        id = anonymous.id;
      }

      const pushed = push(
        {
          kind: "relationship",
          id,
          type: operatorType(statement.operator),
          ...(statement.label === undefined ? {} : { name: statement.label }),
          traits: symbol
            ? symbol.traits
            : statement.traits.map((trait) =>
                services.traitOf(trait, statement.span),
              ),
          properties: explicit.rest,
          ends: relationshipEnds(statement.operator, source.ref, target.ref),
        },
        statement.span,
      );

      if (!pushed) continue;

      services.recordRelationship({
        id,
        statement,
        scope: site.scope.path,
        ...(explicit.id === undefined ? {} : { explicitId: explicit.id }),
        ...(anonymous === undefined
          ? {}
          : {
              anonymous: {
                base: anonymous.base,
                index: anonymous.index,
              },
            }),
      });
    } else {
      let previous = services.resolveEndpoint(statement.from, site.scope);

      recordReference(statement.from, previous);

      for (const [linkIndex, link] of statement.links.entries()) {
        const target = services.resolveEndpoint(link.to, site.scope);

        recordReference(link.to, target);

        const anonymous = nextAnonymousId(
          previous.id,
          target.id,
          anonymousCounts,
        );

        const pushed = push(
          {
            kind: "relationship",
            id: anonymous.id,
            type: operatorType(link.operator),
            traits: [],
            properties: {},
            ends: relationshipEnds(link.operator, previous.ref, target.ref),
          },
          link.span,
        );

        if (pushed) {
          services.recordRelationship({
            id: anonymous.id,
            statement,
            scope: site.scope.path,
            link: {
              index: linkIndex,
              span: link.span,
              count: statement.links.length,
            },
            anonymous: {
              base: anonymous.base,
              index: anonymous.index,
            },
          });
        }

        previous = target;
      }
    }
  }

  return relationships;
}

const OPERATOR_TYPES: Record<EdgeOperator, string> = {
  "->": "graph:directed-edge",
  "<-": "graph:directed-edge",
  "<->": "graph:bidirectional-edge",
  "--": "graph:undirected-edge",
};

export function operatorType(operator: EdgeOperator) {
  return OPERATOR_TYPES[operator];
}

function relationshipEnds(
  operator: EdgeOperator,
  source: DraftReference,
  target: DraftReference,
) {
  if (operator === "--") {
    return [
      { role: "end", ref: source },
      { role: "end", ref: target },
    ];
  }

  if (operator === "<-") {
    return [
      { role: "source", ref: target },
      { role: "target", ref: source },
    ];
  }

  return [
    { role: "source", ref: source },
    { role: "target", ref: target },
  ];
}
