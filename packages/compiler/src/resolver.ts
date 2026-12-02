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
  type Id,
  type SourceSpan,
  type Value,
} from "@drawdown/core";
import {
  type EdgeDeclaration,
  type GraphDeclaration,
  type GroupDeclaration,
  type MetaClause,
  type NodeDeclaration,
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
import { operatorType, resolveEdges } from "./edges.ts";
import {
  type RecordedSite,
  type ResolutionGraph,
  type SiteRecord,
} from "./graph/types.ts";
import { propertyRecord } from "./properties.ts";
import {
  createSourceMapBuilder,
  type ReferenceLocation,
  type SourceLocation,
} from "./source-map.ts";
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

export interface ResolveContext {
  readonly track?: boolean;
  readonly reuse?: WeakMap<Statement, SiteRecord>;
}

export interface ResolveResult {
  readonly draft: ReturnType<typeof createDraftDocument>;
  readonly views: readonly ViewSpec[];
  readonly themes: readonly string[];
  readonly imports: readonly string[];
  readonly diagnostics: readonly Diagnostic[];
  readonly entries: readonly SymbolEntry[];
  readonly locations: ReadonlyMap<Id, SourceLocation>;
  readonly references: readonly ReferenceLocation[];
  readonly graph?: ResolutionGraph;
}

const DIRECTIONS = new Set(["right", "left", "up", "down"]);
const VIEW_OPTIONS = new Set(["direction"]);

export function resolveGraph(
  graph: GraphDeclaration,
  options: ResolveOptions,
  context: ResolveContext = {},
) {
  return new Resolver(options, context).run(graph);
}

class Resolver {
  private readonly options: ResolveOptions;
  private readonly track: boolean;
  private readonly reuse: WeakMap<Statement, SiteRecord> | undefined;
  private readonly diagnostics: Diagnostic[] = [];
  private readonly root = new Scope([], null);
  private readonly entries: SymbolEntry[] = [];
  private readonly sourceMap = createSourceMapBuilder();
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
  private sites: RecordedSite[] = [];
  private nextOrder = 0;

  constructor(options: ResolveOptions, context: ResolveContext) {
    this.options = options;
    this.track = context.track ?? false;
    this.reuse = context.reuse;
  }

  run(graph: GraphDeclaration) {
    this.declareStatements(graph.body, this.root, undefined);

    const resolved = resolveEdges({
      edges: this.edges,
      ignored: this.ignored,
      ...(this.reuse === undefined ? {} : { reuse: this.reuse }),
      resolveEndpoint: (name, scope) => this.resolveEndpoint(name, scope),
      report: (severity, code, message, span) =>
        this.report(severity, code, message, span),
      claimAnonymousId: (id, span) => this.claimAnonymousId(id, span),
      traitOf: (raw, span) => this.traitOf(raw, span),
      recordRelationship: (input) => this.sourceMap.recordRelationship(input),
      recordReference: (input) => this.sourceMap.recordReference(input),
      materializeImplicits: (scope, entries) =>
        this.materializeImplicits(scope, entries),
    });

    this.sites = resolved.sites;

    const elements = this.buildElements();

    const draft = createDraftDocument(
      this.options.documentId,
      elements,
      resolved.relationships,
      this.annotations,
    );

    return {
      draft,
      views: this.views,
      themes: this.themes,
      imports: this.imports,
      diagnostics: this.diagnostics,
      entries: this.entries,
      locations: this.sourceMap.build(this.entries, this.ignored),
      references: this.sourceMap.references(),
      ...(this.track ? { graph: { sites: this.sites } } : {}),
    } satisfies ResolveResult;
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
      ...(explicit.id === undefined ? {} : { explicitId: explicit.id }),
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
      ...(explicit.id === undefined ? {} : { explicitId: explicit.id }),
      declaration: statement,
      span: statement.span,
      order: this.nextOrder++,
      typeRef: operatorType(statement.operator),
      traits: statement.traits.map((trait) =>
        this.traitOf(trait, statement.span),
      ),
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

  private resolveEndpoint(name: QualifiedName, scope: Scope) {
    const lookup = this.track
      ? scope.lookupWithProbes(name.parts)
      : { entry: scope.lookup(name.parts), probes: [] };

    const found = lookup.entry;

    if (found) {
      return {
        id: found.id,
        ref: resolvedReference(elementRef(DEFAULT_MODEL_ID, found.id)),
        entry: found,
        probes: lookup.probes,
      };
    }

    if (name.parts.length === 1) {
      const entry = this.createImplicit(name.parts[0]!, scope, name.span);

      return {
        id: entry.id,
        ref: resolvedReference(elementRef(DEFAULT_MODEL_ID, entry.id)),
        entry,
        probes: lookup.probes,
        implicit: {
          id: entry.id,
          alias: entry.alias,
          scope: scope.id,
        },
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
      probes: lookup.probes,
    };
  }

  private createImplicit(alias: string, scope: Scope, span: SourceSpan) {
    const entry = this.implicitEntry(alias, scope, span, qualify(scope, alias));

    this.addSymbol(entry);

    return entry;
  }

  private implicitEntry(alias: string, scope: Scope, span: SourceSpan, id: Id) {
    return {
      alias,
      scope,
      qualifiedName: qualify(scope, alias),
      id,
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
    } satisfies SymbolEntry;
  }

  private materializeImplicits(
    scope: Scope,
    entries: readonly {
      readonly alias: string;
      readonly id: Id;
      readonly span: SourceSpan;
    }[],
  ) {
    for (const input of entries) {
      if (qualify(scope, input.alias) !== input.id) return false;

      if (scope.symbols.has(input.alias)) return false;

      if (scope.lookup([input.alias]) !== undefined) return false;

      if (this.claimedIds.has(input.id)) return false;
    }

    for (const input of entries) {
      const entry = this.implicitEntry(
        input.alias,
        scope,
        input.span,
        input.id,
      );

      if (!this.addSymbol(entry)) return false;
    }

    return true;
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
