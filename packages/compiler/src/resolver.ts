import {
  DEFAULT_MODEL_ID,
  DIAGNOSTIC_CODES,
  elementRef,
  error,
  info,
  valueToString,
  warning,
  type Annotation,
  type Diagnostic,
  type DraftElement,
  type DraftReference,
  type DraftRelationship,
  type Id,
  type SourceSpan,
  type Value,
} from "@drawdown/core";
import {
  type EdgeDeclaration,
  type EdgeOperator,
  type GraphDeclaration,
  type GroupDeclaration,
  type MetaClause,
  type NodeDeclaration,
  type PropertyBlock,
  type QualifiedName,
  type Statement,
  type ViewDeclaration,
} from "@drawdown/language";
import {
  canonicalizeTypeRef,
  DEFAULT_TYPE,
  type CapabilityRegistry,
} from "@drawdown/schema";
import {
  createDraftDocument,
  extractExplicitId,
  resolvedReference,
  unresolvedReference,
} from "./draft.ts";
import { qualify, Scope, type EdgeSite, type SymbolEntry } from "./symbols.ts";

export interface ViewSpec {
  readonly id: string;
  readonly name: string;
  readonly options: Readonly<Record<string, Value>>;
}

export interface ResolveOptions {
  readonly strict: boolean;
  readonly registry: CapabilityRegistry;
  readonly documentId: string;
  readonly path?: string;
}

export interface ResolveResult {
  readonly draft: ReturnType<typeof createDraftDocument>;
  readonly views: readonly ViewSpec[];
  readonly themes: readonly string[];
  readonly imports: readonly string[];
  readonly diagnostics: readonly Diagnostic[];
  readonly entries: readonly SymbolEntry[];
}

const DIRECTIONS = new Set(["right", "left", "up", "down"]);
const VIEW_OPTIONS = new Set(["direction"]);

export function resolveGraph(graph: GraphDeclaration, options: ResolveOptions) {
  return new Resolver(options).run(graph);
}

class Resolver {
  private readonly options: ResolveOptions;
  private readonly diagnostics: Diagnostic[] = [];
  private readonly root = new Scope([], null);
  private readonly entries: SymbolEntry[] = [];
  private readonly edges: EdgeSite[] = [];
  private readonly views: ViewSpec[] = [];
  private readonly themes: string[] = [];
  private readonly imports: string[] = [];
  private readonly annotations: Annotation[] = [];
  private readonly ignored = new Set<SymbolEntry>();
  private readonly claimedIds = new Map<
    Id,
    { readonly span: SourceSpan; readonly label: string }
  >();
  private nextOrder = 0;

  constructor(options: ResolveOptions) {
    this.options = options;
  }

  run(graph: GraphDeclaration) {
    this.declareStatements(graph.body, this.root, undefined);

    const relationships = this.processEdges();
    const elements = this.buildElements();

    const draft = createDraftDocument(
      this.options.documentId,
      elements,
      relationships,
      this.annotations,
    );

    return {
      draft,
      views: this.views,
      themes: this.themes,
      imports: this.imports,
      diagnostics: this.diagnostics,
      entries: this.entries,
    };
  }

  private declareStatements(
    statements: readonly Statement[],
    scope: Scope,
    parent: SymbolEntry | undefined,
  ): void {
    for (const statement of statements) {
      switch (statement.kind) {
        case "node":
          this.declareNode(statement, scope, parent);

          break;
        case "group": {
          const entry = this.declareGroup(statement, scope, parent);
          const child = scope.child(statement.alias);

          if (!child.owner) {
            child.owner = entry ?? scope.lookupLocal(statement.alias) ?? parent;
          }

          this.declareStatements(statement.body, child, child.owner);

          break;
        }
        case "edge":
          if (statement.alias) {
            this.declareRelationshipSymbol(statement, scope, parent);
          }

          this.edges.push({ statement, scope });

          break;
        case "chain":
          this.edges.push({ statement, scope });

          break;
        case "view":
          this.collectView(statement);

          break;
        case "theme":
          this.themes.push(statement.name);

          this.report(
            "warning",
            DIAGNOSTIC_CODES.themeNotApplied,
            `theme \`${statement.name}\` is parsed but themes are not applied in V1`,
            statement.span,
          );

          break;
        case "import":
          this.imports.push(statement.specifier);

          this.report(
            "warning",
            DIAGNOSTIC_CODES.importUnsupported,
            `import \`${statement.specifier}\` is parsed but imports are not resolved in V1`,
            statement.span,
          );

          break;
      }
    }
  }

  private declareNode(
    statement: NodeDeclaration,
    scope: Scope,
    parent: SymbolEntry | undefined,
  ) {
    const properties = propertyRecord(statement.properties);
    const explicit = extractExplicitId(properties);

    if (explicit.invalid !== undefined) {
      this.report(
        "error",
        DIAGNOSTIC_CODES.syntax,
        "the `id` property must be a non-empty string",
        statement.span,
      );
    }

    const id = explicit.id ?? qualify(scope, statement.alias);

    const entry: SymbolEntry = {
      alias: statement.alias,
      scope,
      qualifiedName: qualify(scope, statement.alias),
      id,
      kind: "element",
      declaration: statement,
      span: statement.span,
      order: this.nextOrder++,
      ...(statement.label === undefined ? {} : { label: statement.label }),
      typeRef: this.typeOf(statement.type, statement.span),
      traits: statement.traits.map((trait) =>
        this.traitOf(trait, statement.span),
      ),
      properties: explicit.rest,
      metadata: statement.metadata,
      ...(parent === undefined ? {} : { parent }),
      implicit: false,
    };

    this.addSymbol(entry);
  }

  private declareGroup(
    statement: GroupDeclaration,
    scope: Scope,
    parent: SymbolEntry | undefined,
  ) {
    const entry: SymbolEntry = {
      alias: statement.alias,
      scope,
      qualifiedName: qualify(scope, statement.alias),
      id: qualify(scope, statement.alias),
      kind: "element",
      declaration: statement,
      span: statement.span,
      order: this.nextOrder++,
      ...(statement.label === undefined ? {} : { label: statement.label }),
      typeRef: "graph:group",
      traits: [],
      properties: {},
      metadata: statement.metadata,
      ...(parent === undefined ? {} : { parent }),
      implicit: false,
    };

    return this.addSymbol(entry) ? entry : undefined;
  }

  private declareRelationshipSymbol(
    statement: EdgeDeclaration,
    scope: Scope,
    parent: SymbolEntry | undefined,
  ) {
    const properties = propertyRecord(statement.properties);
    const explicit = extractExplicitId(properties);

    if (explicit.invalid !== undefined) {
      this.report(
        "error",
        DIAGNOSTIC_CODES.syntax,
        "the `id` property must be a non-empty string",
        statement.span,
      );
    }

    const alias = statement.alias ?? "";

    const entry: SymbolEntry = {
      alias,
      scope,
      qualifiedName: qualify(scope, alias),
      id: explicit.id ?? qualify(scope, alias),
      kind: "relationship",
      declaration: statement,
      span: statement.span,
      order: this.nextOrder++,
      typeRef: operatorType(statement.operator),
      traits: [],
      properties: explicit.rest,
      metadata: statement.metadata,
      ...(parent === undefined ? {} : { parent }),
      edge: {
        operator: statement.operator,
        from: statement.from,
        to: statement.to,
        ...(statement.label === undefined ? {} : { label: statement.label }),
      },
      implicit: false,
    };

    this.addSymbol(entry);
  }

  private addSymbol(entry: SymbolEntry) {
    const existing = entry.scope.symbols.get(entry.alias);

    if (existing) {
      this.report(
        "error",
        DIAGNOSTIC_CODES.duplicateSymbol,
        `duplicate name \`${entry.alias}\` in this scope`,
        entry.span,
        { message: "first declared here", span: existing.span },
      );

      return false;
    }

    entry.scope.symbols.set(entry.alias, entry);

    this.entries.push(entry);

    this.collectAnnotations(entry);

    this.claimId(entry);

    return true;
  }

  private claimId(entry: SymbolEntry) {
    const existing = this.claimedIds.get(entry.id);

    if (existing) {
      this.report(
        "error",
        DIAGNOSTIC_CODES.duplicateId,
        `duplicate id \`${entry.id}\``,
        entry.span,
        { message: `first used by ${existing.label}`, span: existing.span },
      );

      this.ignored.add(entry);

      return;
    }

    this.claimedIds.set(entry.id, {
      span: entry.span,
      label: entry.kind === "element" ? "an element" : "a relationship",
    });
  }

  private collectAnnotations(entry: SymbolEntry) {
    entry.metadata.forEach((meta: MetaClause, index: number) => {
      this.annotations.push({
        id: `~ann:${entry.id}#${index}`,
        type: "core:annotation",
        targets: [elementRef(DEFAULT_MODEL_ID, entry.id)],
        body: {
          type: "text",
          value: meta.value === undefined ? "" : valueToString(meta.value),
        },
        motivation: meta.name,
      });
    });
  }

  private processEdges() {
    const relationships: Record<Id, DraftRelationship> = {};
    const anonymousCounts = new Map<string, number>();

    const push = (relationship: DraftRelationship, span: SourceSpan) => {
      if (relationships[relationship.id]) {
        this.report(
          "error",
          DIAGNOSTIC_CODES.duplicateId,
          `duplicate relationship id \`${relationship.id}\``,
          span,
        );

        return;
      }

      relationships[relationship.id] = relationship;
    };

    for (const site of this.edges) {
      const statement = site.statement;

      if (statement.kind === "edge") {
        const symbol = statement.alias
          ? site.scope.symbols.get(statement.alias)
          : undefined;

        if (statement.alias && (!symbol || symbol.kind !== "relationship")) {
          continue;
        }

        if (symbol && this.ignored.has(symbol)) continue;

        const source = this.resolveEndpoint(statement.from, site.scope);
        const target = this.resolveEndpoint(statement.to, site.scope);
        const properties = propertyRecord(statement.properties);
        const explicit = extractExplicitId(properties);
        let id: string;

        if (symbol) {
          id = symbol.id;
        } else if (explicit.id) {
          id = explicit.id;

          if (!this.claimAnonymousId(id, statement.span)) continue;
        } else {
          id = this.anonymousId(source.id, target.id, anonymousCounts);
        }

        push(
          {
            kind: "relationship",
            id,
            type: operatorType(statement.operator),
            ...(statement.label === undefined ? {} : { name: statement.label }),
            traits: [],
            properties: explicit.rest,
            ends: relationshipEnds(statement.operator, source.ref, target.ref),
          },
          statement.span,
        );
      } else {
        let previous = this.resolveEndpoint(statement.from, site.scope);

        for (const link of statement.links) {
          const target = this.resolveEndpoint(link.to, site.scope);
          const id = this.anonymousId(previous.id, target.id, anonymousCounts);

          push(
            {
              kind: "relationship",
              id,
              type: operatorType(link.operator),
              traits: [],
              properties: {},
              ends: relationshipEnds(link.operator, previous.ref, target.ref),
            },
            link.span,
          );

          previous = target;
        }
      }
    }

    return relationships;
  }

  private claimAnonymousId(id: string, span: SourceSpan) {
    if (this.claimedIds.has(id)) {
      this.report(
        "error",
        DIAGNOSTIC_CODES.duplicateId,
        `duplicate id \`${id}\``,
        span,
      );

      return false;
    }

    this.claimedIds.set(id, { span, label: "a relationship" });

    return true;
  }

  private anonymousId(
    sourceId: string,
    targetId: string,
    counts: Map<string, number>,
  ) {
    const base = `~e:${sourceId}->${targetId}`;
    const count = counts.get(base) ?? 0;

    counts.set(base, count + 1);

    return count === 0 ? base : `${base}#${count}`;
  }

  private resolveEndpoint(name: QualifiedName, scope: Scope) {
    const found = scope.lookup(name.parts);

    if (found) {
      return {
        id: found.id,
        ref: resolvedReference(elementRef(DEFAULT_MODEL_ID, found.id)),
        entry: found,
      };
    }

    if (name.parts.length === 1) {
      const entry = this.createImplicit(name.parts[0]!, scope, name.span);

      return {
        id: entry.id,
        ref: resolvedReference(elementRef(DEFAULT_MODEL_ID, entry.id)),
        entry,
      };
    }

    const symbol = name.parts.join(".");
    const message = `cannot resolve \`${symbol}\``;

    if (this.options.strict) {
      this.report(
        "error",
        DIAGNOSTIC_CODES.unresolvedReference,
        message,
        name.span,
      );
    } else {
      this.report(
        "warning",
        DIAGNOSTIC_CODES.unresolvedDraft,
        message,
        name.span,
      );
    }

    return {
      id: symbol,
      ref: unresolvedReference(symbol, scope.id),
    };
  }

  private createImplicit(alias: string, scope: Scope, span: SourceSpan) {
    const entry: SymbolEntry = {
      alias,
      scope,
      qualifiedName: qualify(scope, alias),
      id: qualify(scope, alias),
      kind: "element",
      declaration: null,
      span,
      order: this.nextOrder++,
      typeRef: DEFAULT_TYPE,
      traits: [],
      properties: {},
      metadata: [],
      ...(scope.owner === undefined ? {} : { parent: scope.owner }),
      implicit: true,
    };

    this.addSymbol(entry);

    return entry;
  }

  private buildElements() {
    const elements: Record<Id, DraftElement> = {};

    for (const entry of this.sortedEntries()) {
      if (entry.kind !== "element" || this.ignored.has(entry)) continue;

      elements[entry.id] = {
        kind: "element",
        id: entry.id,
        type: entry.typeRef ?? DEFAULT_TYPE,
        name: entry.label ?? entry.alias,
        traits: entry.traits,
        properties: entry.properties,
        ...(entry.parent === undefined
          ? {}
          : {
              parent: resolvedReference(
                elementRef(DEFAULT_MODEL_ID, entry.parent.id),
              ),
            }),
      };
    }

    return elements;
  }

  private sortedEntries() {
    return this.entries.toSorted((first, second) => first.order - second.order);
  }

  private collectView(statement: ViewDeclaration) {
    const options: Record<string, Value> = {};

    for (const entry of statement.properties.entries) {
      options[entry.key] = entry.value;
    }

    for (const key of Object.keys(options)) {
      if (!VIEW_OPTIONS.has(key)) {
        this.report(
          "warning",
          DIAGNOSTIC_CODES.unsupportedViewOption,
          `view option \`${key}\` is not supported in V1 and will be ignored`,
          statement.span,
        );
      }
    }

    const direction = options["direction"];

    if (
      direction !== undefined &&
      (typeof direction !== "string" || !DIRECTIONS.has(direction))
    ) {
      this.report(
        "warning",
        DIAGNOSTIC_CODES.unsupportedViewOption,
        "view direction must be one of: right, left, up, down",
        statement.span,
      );
    }

    this.views.push({
      id: `view-${this.views.length + 1}`,
      name: statement.name,
      options,
    });
  }

  private typeOf(raw: string | undefined, span: SourceSpan) {
    if (raw === undefined) return DEFAULT_TYPE;

    const canonical = canonicalizeTypeRef(raw);

    if (!this.options.registry.resolveType(canonical)) {
      this.report(
        this.options.strict ? "error" : "warning",
        DIAGNOSTIC_CODES.unknownType,
        `unknown type \`${canonical}\``,
        span,
      );
    }

    return canonical;
  }

  private traitOf(raw: string, span: SourceSpan) {
    const canonical = canonicalizeTypeRef(raw);

    if (!this.options.registry.resolveTrait(canonical)) {
      this.report(
        this.options.strict ? "error" : "warning",
        DIAGNOSTIC_CODES.unknownTrait,
        `unknown trait \`${canonical}\``,
        span,
      );
    }

    return canonical;
  }

  private report(
    severity: "error" | "warning" | "info",
    code: Diagnostic["code"],
    message: string,
    span: SourceSpan,
    related?: { message: string; span?: SourceSpan },
  ) {
    const base = {
      code,
      message,
      span,
      ...(this.options.path === undefined ? {} : { path: this.options.path }),
      ...(related === undefined ? {} : { related: [related] }),
    };

    if (severity === "error") this.diagnostics.push(error(base));
    else if (severity === "warning") this.diagnostics.push(warning(base));
    else this.diagnostics.push(info(base));
  }
}

function propertyRecord(block: PropertyBlock | undefined) {
  const result: Record<string, Value> = {};

  if (!block) return result;

  for (const entry of block.entries) result[entry.key] = entry.value;

  return result;
}

const OPERATOR_TYPES: Record<EdgeOperator, string> = {
  "->": "graph:directed-edge",
  "<-": "graph:directed-edge",
  "<->": "graph:bidirectional-edge",
  "--": "graph:undirected-edge",
};

function operatorType(operator: EdgeOperator) {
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
