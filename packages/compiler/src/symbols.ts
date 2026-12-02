import {
  type Id,
  type SourceSpan,
  type TypeRef,
  type Value,
} from "@drawdown/core";
import {
  type ChainExpression,
  type EdgeDeclaration,
  type EdgeOperator,
  type GroupDeclaration,
  type MetaClause,
  type NodeDeclaration,
  type QualifiedName,
} from "@drawdown/language";
import { type LookupProbe } from "./graph/types.ts";

export interface EdgeInfo {
  readonly operator: EdgeOperator;
  readonly from: QualifiedName;
  readonly to: QualifiedName;
  readonly label?: string;
}

export interface SymbolEntry {
  readonly alias: string;
  readonly scope: Scope;
  readonly qualifiedName: string;
  readonly id: Id;
  readonly kind: "element" | "relationship";
  readonly explicitId?: string;
  readonly declaration:
    | NodeDeclaration
    | GroupDeclaration
    | EdgeDeclaration
    | null;
  readonly span: SourceSpan;
  readonly order: number;
  readonly label?: string;
  readonly typeRef?: TypeRef;
  readonly traits: readonly string[];
  readonly properties: Readonly<Record<string, Value>>;
  readonly metadata: readonly MetaClause[];
  readonly parent?: SymbolEntry;
  readonly edge?: EdgeInfo;
  readonly implicit: boolean;
}

export interface EdgeSite {
  readonly statement: EdgeDeclaration | ChainExpression;
  readonly scope: Scope;
}

/**
 * A lexical scope: the graph body, or the body of a group. Aliases are unique
 * inside a scope; qualified names (`backend.api`) cross scope boundaries.
 */
export class Scope {
  readonly path: readonly string[];
  readonly parent: Scope | null;
  readonly symbols = new Map<string, SymbolEntry>();
  readonly children = new Map<string, Scope>();
  owner: SymbolEntry | undefined;

  constructor(path: readonly string[], parent: Scope | null) {
    this.path = path;
    this.parent = parent;
  }

  get id() {
    return this.path.join(".");
  }

  get isRoot() {
    return this.parent === null;
  }

  root() {
    return rootOf(this);
  }

  child(name: string) {
    const existing = this.children.get(name);

    if (existing) return existing;

    const created = new Scope([...this.path, name], this);

    this.children.set(name, created);

    return created;
  }

  lookupLocal(alias: string) {
    return this.symbols.get(alias);
  }

  lookup(parts: readonly string[]) {
    return this.lookupWithProbes(parts).entry;
  }

  /**
   * Resolve a name and record every scope/name probe in resolution order.
   *
   * The probes are the dependency edges of the incremental resolver: a site
   * is reusable only while every probe still returns the same result.
   */
  lookupWithProbes(parts: readonly string[]) {
    const probes: LookupProbe[] = [];

    if (parts.length === 0) return { entry: undefined, probes };

    if (parts.length === 1) {
      return lookupSingle(this, parts[0]!, probes);
    }

    const fromRoot = lookupRelativeWithProbes(this.root(), parts);

    probes.push(...fromRoot.probes);

    if (fromRoot.entry !== undefined) {
      return { entry: fromRoot.entry, probes };
    }

    const fromCurrent = lookupRelativeWithProbes(this, parts);

    probes.push(...fromCurrent.probes);

    return { entry: fromCurrent.entry, probes };
  }

  entries() {
    return [...this.symbols.values()];
  }
}

function rootOf(scope: Scope): Scope {
  return scope.parent === null ? scope : rootOf(scope.parent);
}

function lookupSingle(start: Scope, alias: string, probes: LookupProbe[]) {
  let scope: Scope | null = start;

  while (scope !== null) {
    const entry = scope.symbols.get(alias);

    probes.push(symbolProbe(scope, alias, entry));

    if (entry !== undefined) return { entry, probes };

    scope = scope.parent;
  }

  return { entry: undefined, probes };
}

function symbolProbe(
  scope: Scope,
  alias: string,
  entry: SymbolEntry | undefined,
) {
  if (entry === undefined) {
    return {
      kind: "symbol",
      scope: scope.id,
      name: alias,
      found: false,
    } satisfies LookupProbe;
  }

  return {
    kind: "symbol",
    scope: scope.id,
    name: alias,
    found: true,
    id: entry.id,
    symbolKind: entry.kind,
    implicit: entry.implicit,
  } satisfies LookupProbe;
}

function childProbe(scope: Scope, name: string) {
  return {
    kind: "child",
    scope: scope.id,
    name,
    found: scope.children.has(name),
  } satisfies LookupProbe;
}

function lookupRelativeWithProbes(start: Scope, parts: readonly string[]) {
  const probes: LookupProbe[] = [];
  let scope: Scope = start;

  for (let index = 0; index < parts.length - 1; index += 1) {
    const part = parts[index]!;

    probes.push(childProbe(scope, part));

    const next = scope.children.get(part);

    if (!next) return { entry: undefined, probes };

    scope = next;
  }

  const alias = parts[parts.length - 1]!;
  const entry = scope.symbols.get(alias);

  probes.push(symbolProbe(scope, alias, entry));

  return { entry, probes };
}

export function qualify(scope: Scope, alias: string) {
  return [...scope.path, alias].join(".");
}

export function formatQualifiedName(name: QualifiedName) {
  return name.parts.join(".");
}
