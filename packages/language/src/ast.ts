import { type SourceSpan, type Value } from "@drawdown/core";

export interface AstNode {
  readonly kind: string;
  readonly span: SourceSpan;

  /** Comments attached immediately before the node's first token. */
  readonly leadingComments: readonly string[];
}

export interface QualifiedName {
  readonly parts: readonly string[];
  readonly span: SourceSpan;
}

export interface MetaClause {
  readonly name: string;
  readonly value?: Value;
  readonly span: SourceSpan;
}

export interface PropertyEntry {
  readonly key: string;
  readonly value: Value;
  readonly span: SourceSpan;
}

export interface PropertyBlock {
  readonly entries: readonly PropertyEntry[];
  readonly span: SourceSpan;
}

export type EdgeOperator = "->" | "<-" | "<->" | "--";

export interface NodeDeclaration extends AstNode {
  readonly kind: "node";
  readonly alias: string;
  readonly type?: string;
  readonly label?: string;
  readonly traits: readonly string[];
  readonly metadata: readonly MetaClause[];
  readonly properties?: PropertyBlock;
}

export interface GroupDeclaration extends AstNode {
  readonly kind: "group";
  readonly alias: string;
  readonly label?: string;
  readonly metadata: readonly MetaClause[];
  readonly body: readonly Statement[];
}

export interface EdgeDeclaration extends AstNode {
  readonly kind: "edge";
  readonly alias?: string;
  readonly operator: EdgeOperator;
  readonly from: QualifiedName;
  readonly to: QualifiedName;
  readonly label?: string;
  readonly traits: readonly string[];
  readonly metadata: readonly MetaClause[];
  readonly properties?: PropertyBlock;
}

export interface ChainLink {
  readonly operator: EdgeOperator;
  readonly to: QualifiedName;
  readonly span: SourceSpan;
}

export interface ChainExpression extends AstNode {
  readonly kind: "chain";
  readonly from: QualifiedName;
  readonly links: readonly ChainLink[];
}

export interface ViewDeclaration extends AstNode {
  readonly kind: "view";
  readonly name: string;
  readonly properties: PropertyBlock;
}

export interface ThemeDeclaration extends AstNode {
  readonly kind: "theme";
  readonly name: string;
  readonly properties: PropertyBlock;
}

export interface ImportDeclaration extends AstNode {
  readonly kind: "import";
  readonly specifier: string;
}

export type Statement =
  | NodeDeclaration
  | GroupDeclaration
  | EdgeDeclaration
  | ChainExpression
  | ViewDeclaration
  | ThemeDeclaration
  | ImportDeclaration;

export interface GraphDeclaration extends AstNode {
  readonly kind: "graph";
  readonly name?: string;
  readonly body: readonly Statement[];
}

export interface DocumentAst extends AstNode {
  readonly kind: "document";
  readonly graph: GraphDeclaration | null;
}

export function isNodeDeclaration(
  statement: Statement,
): statement is NodeDeclaration {
  return statement.kind === "node";
}

export function isGroupDeclaration(
  statement: Statement,
): statement is GroupDeclaration {
  return statement.kind === "group";
}

export function isEdgeStatement(
  statement: Statement,
): statement is EdgeDeclaration | ChainExpression {
  return statement.kind === "edge" || statement.kind === "chain";
}

export function isViewDeclaration(
  statement: Statement,
): statement is ViewDeclaration {
  return statement.kind === "view";
}

export function isThemeDeclaration(
  statement: Statement,
): statement is ThemeDeclaration {
  return statement.kind === "theme";
}

export function isImportDeclaration(
  statement: Statement,
): statement is ImportDeclaration {
  return statement.kind === "import";
}
