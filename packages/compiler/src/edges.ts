import {
  DIAGNOSTIC_CODES,
  type Diagnostic,
  type DraftReference,
  type DraftRelationship,
  type Id,
  type SourceSpan,
} from "@drawdown/core";
import {
  type ChainExpression,
  type EdgeDeclaration,
  type EdgeOperator,
  type QualifiedName,
  type Statement,
} from "@drawdown/language";
import { extractExplicitId } from "./draft.ts";
import { siteKeyOf } from "./graph/keys.ts";
import {
  type ImplicitCreation,
  type LookupProbe,
  type RecordedSite,
  type SiteEndpoint,
  type SiteRecord,
} from "./graph/types.ts";
import { propertyRecord } from "./properties.ts";
import {
  nextAnonymousId,
  type ReferenceLocation,
  type RelationshipLocationInput,
} from "./source-map.ts";
import { type EdgeSite, type Scope, type SymbolEntry } from "./symbols.ts";

export interface EdgeResolution {
  readonly id: Id;
  readonly ref: DraftReference;
  readonly probes: readonly LookupProbe[];
  readonly implicit?: {
    readonly id: Id;
    readonly alias: string;
    readonly scope: string;
  };
}

export interface EdgeServices {
  readonly edges: readonly EdgeSite[];
  readonly ignored: ReadonlySet<SymbolEntry>;
  readonly reuse?: WeakMap<Statement, SiteRecord>;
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
  materializeImplicits(
    scope: Scope,
    entries: readonly {
      readonly alias: string;
      readonly id: Id;
      readonly span: SourceSpan;
    }[],
  ): boolean;
}

export function resolveEdges(services: EdgeServices) {
  const { edges, ignored } = services;

  const relationships: Record<Id, DraftRelationship> = {};
  const anonymousCounts = new Map<string, number>();
  const sites: RecordedSite[] = [];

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

  const recordReference = (
    statement: Statement,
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

  const recordEdgeLocation = (
    site: EdgeSite,
    statement: EdgeDeclaration,
    id: Id,
    explicitId: string | undefined,
    anonymous: { base: string; index: number } | undefined,
  ) => {
    services.recordRelationship({
      id,
      statement,
      scope: site.scope.path,
      ...(explicitId === undefined ? {} : { explicitId }),
      ...(anonymous === undefined ? {} : { anonymous }),
    });
  };

  const normalEdge = (site: EdgeSite, statement: EdgeDeclaration) => {
    const symbol = statement.alias
      ? site.scope.symbols.get(statement.alias)
      : undefined;

    if (statement.alias && (!symbol || symbol.kind !== "relationship")) {
      return null;
    }

    if (symbol && ignored.has(symbol)) return null;

    const source = services.resolveEndpoint(statement.from, site.scope);
    const target = services.resolveEndpoint(statement.to, site.scope);

    recordReference(statement, statement.from, source);

    recordReference(statement, statement.to, target);

    const properties = propertyRecord(statement.properties);
    const explicit = extractExplicitId(properties);
    let id: string;
    let anonymous: { id: string; base: string; index: number } | undefined;

    if (symbol) {
      id = symbol.id;
    } else if (explicit.id) {
      id = explicit.id;

      if (!services.claimAnonymousId(id, statement.span)) {
        return siteRecordOf(site, statement, [
          endpointOf(statement.from, source),
          endpointOf(statement.to, target),
        ]);
      }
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

    if (pushed) {
      recordEdgeLocation(
        site,
        statement,
        id,
        explicit.id,
        anonymous === undefined
          ? undefined
          : { base: anonymous.base, index: anonymous.index },
      );
    }

    return siteRecordOf(
      site,
      statement,
      [endpointOf(statement.from, source), endpointOf(statement.to, target)],
      implicitOf(source, 0).concat(implicitOf(target, 1)),
      pushed ? [id] : [],
    );
  };

  const normalChain = (site: EdgeSite, statement: ChainExpression) => {
    let previous = services.resolveEndpoint(statement.from, site.scope);

    recordReference(statement, statement.from, previous);

    const endpoints: SiteEndpoint[] = [endpointOf(statement.from, previous)];

    const implicits: ImplicitCreation[] = implicitOf(previous, 0);
    const relationshipIds: Id[] = [];

    for (const [linkIndex, link] of statement.links.entries()) {
      const target = services.resolveEndpoint(link.to, site.scope);

      recordReference(statement, link.to, target);

      endpoints.push(endpointOf(link.to, target));

      implicits.push(...implicitOf(target, linkIndex + 1));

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
        relationshipIds.push(anonymous.id);

        services.recordRelationship({
          id: anonymous.id,
          statement,
          scope: site.scope.path,
          link: {
            index: linkIndex,
            span: link.span,
            count: statement.links.length,
          },
          anonymous: { base: anonymous.base, index: anonymous.index },
        });
      }

      previous = target;
    }

    return siteRecordOf(site, statement, endpoints, implicits, relationshipIds);
  };

  const reuseEdge = (
    site: EdgeSite,
    statement: EdgeDeclaration,
    reuse: SiteRecord,
  ) => {
    if (reuse.endpoints.length !== 2) return null;

    const symbol = statement.alias
      ? site.scope.symbols.get(statement.alias)
      : undefined;

    if (statement.alias && (!symbol || symbol.kind !== "relationship")) {
      return null;
    }

    if (symbol && ignored.has(symbol)) return null;

    const properties = propertyRecord(statement.properties);
    const explicit = extractExplicitId(properties);

    if (symbol && reuse.relationships[0] !== symbol.id) return null;

    if (
      explicit.id !== undefined &&
      reuse.relationships[0] !== undefined &&
      reuse.relationships[0] !== explicit.id
    ) {
      return null;
    }

    if (!materialize(site, statement, reuse)) return null;

    const source = reuse.endpoints[0]!;
    const target = reuse.endpoints[1]!;

    recordReference(statement, statement.from, source);

    recordReference(statement, statement.to, target);

    let id: string;
    let anonymous: { id: string; base: string; index: number } | undefined;

    if (symbol) {
      id = symbol.id;
    } else if (explicit.id) {
      id = explicit.id;

      if (!services.claimAnonymousId(id, statement.span)) {
        return siteRecordOf(site, statement, reuse.endpoints);
      }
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

    if (pushed) {
      recordEdgeLocation(
        site,
        statement,
        id,
        explicit.id,
        anonymous === undefined
          ? undefined
          : { base: anonymous.base, index: anonymous.index },
      );
    }

    return siteRecordOf(
      site,
      statement,
      reuse.endpoints,
      reuse.implicits,
      pushed ? [id] : [],
    );
  };

  const reuseChain = (
    site: EdgeSite,
    statement: ChainExpression,
    reuse: SiteRecord,
  ) => {
    if (reuse.endpoints.length !== statement.links.length + 1) return null;

    if (!materialize(site, statement, reuse)) return null;

    const endpoints = reuse.endpoints;
    const relationshipIds: Id[] = [];

    recordReference(statement, statement.from, endpoints[0]!);

    let previous = endpoints[0]!;

    for (const [linkIndex, link] of statement.links.entries()) {
      const target = endpoints[linkIndex + 1]!;

      recordReference(statement, link.to, target);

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
        relationshipIds.push(anonymous.id);

        services.recordRelationship({
          id: anonymous.id,
          statement,
          scope: site.scope.path,
          link: {
            index: linkIndex,
            span: link.span,
            count: statement.links.length,
          },
          anonymous: { base: anonymous.base, index: anonymous.index },
        });
      }

      previous = target;
    }

    return siteRecordOf(
      site,
      statement,
      endpoints,
      reuse.implicits,
      relationshipIds,
    );
  };

  const materialize = (
    site: EdgeSite,
    statement: EdgeDeclaration | ChainExpression,
    reuse: SiteRecord,
  ) => {
    if (reuse.implicits.length === 0) return true;

    const entries: { alias: string; id: Id; span: SourceSpan }[] = [];

    for (const implicit of reuse.implicits) {
      if (implicit.scope !== site.scope.id) return false;

      const name = endpointName(statement, implicit.endpoint);

      if (name === undefined) return false;

      entries.push({ alias: implicit.alias, id: implicit.id, span: name.span });
    }

    return services.materializeImplicits(site.scope, entries);
  };

  for (const site of edges) {
    const statement = site.statement;
    const key = siteKeyOf(statement);
    const reuse = services.reuse?.get(statement);

    if (
      reuse !== undefined &&
      reuse.scope === site.scope.id &&
      reuse.key === key
    ) {
      const record =
        statement.kind === "edge"
          ? reuseEdge(site, statement, reuse)
          : reuseChain(site, statement, reuse);

      if (record !== null) {
        sites.push({ span: statement.span, record });

        continue;
      }
    }

    if (statement.kind === "edge") {
      const record = normalEdge(site, statement);

      if (record !== null) sites.push({ span: statement.span, record });
    } else {
      sites.push({
        span: statement.span,
        record: normalChain(site, statement),
      });
    }
  }

  return { relationships, sites };
}

function siteRecordOf(
  site: EdgeSite,
  statement: EdgeDeclaration | ChainExpression,
  endpoints: readonly SiteEndpoint[],
  implicits: readonly ImplicitCreation[] = [],
  relationships: readonly Id[] = [],
) {
  return {
    key: siteKeyOf(statement),
    scope: site.scope.id,
    endpoints,
    implicits,
    relationships,
  };
}

function endpointOf(name: QualifiedName, resolution: EdgeResolution) {
  return {
    parts: name.parts,
    id: resolution.id,
    ref: resolution.ref,
    probes: resolution.probes,
  } satisfies SiteEndpoint;
}

function implicitOf(resolution: EdgeResolution, endpoint: number) {
  return resolution.implicit === undefined
    ? []
    : ([{ ...resolution.implicit, endpoint }] satisfies ImplicitCreation[]);
}

function endpointName(
  statement: EdgeDeclaration | ChainExpression,
  index: number,
) {
  if (statement.kind === "edge") {
    if (index === 0) return statement.from;

    if (index === 1) return statement.to;

    return undefined;
  }

  if (index === 0) return statement.from;

  return statement.links[index - 1]?.to;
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
