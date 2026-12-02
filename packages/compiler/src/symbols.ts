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

  /**
   * Resolution order:
   * 1. a single name is looked up in the current scope, then its ancestors;
   * 2. a dotted name is tried from the root, then from the current scope.
   */
  lookup(parts: readonly string[]) {
    if (parts.length === 0) return undefined;

    const first = parts[0]!;

    if (parts.length === 1) return symbolIn(this, first);

    return lookupRelative(this.root(), parts) ?? lookupRelative(this, parts);
  }

  entries() {
    return [...this.symbols.values()];
  }
}

function rootOf(scope: Scope): Scope {
  return scope.parent === null ? scope : rootOf(scope.parent);
}

function symbolIn(scope: Scope, alias: string): SymbolEntry | undefined {
  const own = scope.symbols.get(alias);

  if (own !== undefined) return own;

  return scope.parent === null ? undefined : symbolIn(scope.parent, alias);
}

function lookupRelative(start: Scope, parts: readonly string[]) {
  let scope: Scope = start;

  for (let index = 0; index < parts.length - 1; index += 1) {
    const next = scope.children.get(parts[index]!);

    if (!next) return undefined;

    scope = next;
  }

  return scope.symbols.get(parts[parts.length - 1]!);
}

export function qualify(scope: Scope, alias: string) {
  return [...scope.path, alias].join(".");
}

export function formatQualifiedName(name: QualifiedName) {
  return name.parts.join(".");
}
