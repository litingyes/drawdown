import {
  DEFAULT_MODEL_ID,
  canonicalJson,
  elementRef,
  valueToString,
  type Annotation,
  type CompilationState,
  type Diagnostic,
  type DraftDocument,
  type Id,
  type SourceFile,
  type SourceSpan,
} from "@drawdown/core";
import {
  type EdgeDeclaration,
  type NodeDeclaration,
  type ParseResult,
  type Statement,
} from "@drawdown/language";
import { extractExplicitId } from "../draft.ts";
import { propertyRecord } from "../properties.ts";
import { type ViewSpec } from "../resolver.ts";
import { type ReferenceLocation, type SourceLocation } from "../source-map.ts";

export interface UnitSnapshot {
  readonly path: string;
  readonly statement: Statement;
  readonly semanticKey: string;
  readonly topologyKey: string;
  readonly span: SourceSpan;
}

export interface IdMaps {
  readonly elementIds: ReadonlyMap<string, string>;
  readonly relationshipIds: ReadonlyMap<string, readonly string[]>;
}

export interface SessionSnapshot {
  readonly parsed: ParseResult;
  readonly source: SourceFile;
  readonly state: CompilationState;
  readonly draft: DraftDocument;
  readonly spanById: ReadonlyMap<Id, SourceSpan>;
  readonly locations: ReadonlyMap<Id, SourceLocation>;
  readonly references: readonly ReferenceLocation[];
  readonly views: readonly ViewSpec[];
  readonly themes: readonly string[];
  readonly imports: readonly string[];
  readonly parseDiagnostics: readonly Diagnostic[];
  readonly resolvedDiagnostics: readonly Diagnostic[];
  readonly validatedDiagnostics: readonly Diagnostic[];
  readonly units: ReadonlyMap<string, UnitSnapshot>;
  readonly topology: string;
  readonly ids: IdMaps;
}

function semanticKeyOf(statement: Statement) {
  return JSON.stringify(semanticStatement(statement));
}

function semanticStatement(statement: Statement): unknown {
  switch (statement.kind) {
    case "node":
      return {
        kind: "node",
        alias: statement.alias,
        type: statement.type ?? null,
        label: statement.label ?? null,
        traits: statement.traits,
        metadata: statement.metadata.map(semanticMeta),
        properties: semanticProperties(statement.properties),
      };
    case "group":
      return {
        kind: "group",
        alias: statement.alias,
        label: statement.label ?? null,
        metadata: statement.metadata.map(semanticMeta),
        body: statement.body.map(semanticStatement),
      };
    case "edge":
      return {
        kind: "edge",
        alias: statement.alias ?? null,
        operator: statement.operator,
        from: statement.from.parts,
        to: statement.to.parts,
        label: statement.label ?? null,
        traits: statement.traits,
        metadata: statement.metadata.map(semanticMeta),
        properties: semanticProperties(statement.properties),
      };
    case "chain":
      return {
        kind: "chain",
        from: statement.from.parts,
        links: statement.links.map((link) => ({
          operator: link.operator,
          to: link.to.parts,
        })),
      };
    case "view":
    case "theme":
      return {
        kind: statement.kind,
        name: statement.name,
        properties: semanticProperties(statement.properties),
      };
    case "import":
      return { kind: "import", specifier: statement.specifier };
    default:
      throw new Error("unreachable statement kind");
  }
}

function semanticMeta(meta: {
  readonly name: string;
  readonly value?: unknown;
}) {
  return [
    meta.name,
    meta.value === undefined
      ? { present: false }
      : { present: true, value: canonicalJson(meta.value) },
  ];
}

function semanticProperties(
  block:
    | { readonly entries: readonly { key: string; value: unknown }[] }
    | undefined,
) {
  if (block === undefined) return null;

  return block.entries
    .map((entry) => [entry.key, canonicalJson(entry.value)] as const)
    .toSorted((first, second) => {
      if (first[0] < second[0]) return -1;

      if (first[0] > second[0]) return 1;

      return 0;
    });
}

function explicitIdOf(statement: NodeDeclaration | EdgeDeclaration) {
  const explicit = extractExplicitId(propertyRecord(statement.properties));

  if (explicit.id !== undefined) return explicit.id;

  if (explicit.invalid !== undefined) {
    return `!${canonicalJson(explicit.invalid)}`;
  }

  return "";
}

function topologyKeyOf(statement: Statement, path: string) {
  switch (statement.kind) {
    case "node":
      return `node|${path}|${statement.alias}|${explicitIdOf(statement)}`;
    case "group":
      return `group|${path}|${statement.alias}`;
    case "edge":
      return `edge|${path}|${statement.alias ?? ""}|${explicitIdOf(statement)}|${statement.operator}|${statement.from.parts.join(".")}|${statement.to.parts.join(".")}`;
    case "chain":
      return `chain|${path}|${statement.from.parts.join(".")}|${statement.links
        .map((link) => `${link.operator}${link.to.parts.join(".")}`)
        .join(",")}`;
    case "view":
    case "theme":
    case "import":
      return `${statement.kind}|${path}|${semanticKeyOf(statement)}`;
    default:
      throw new Error("unreachable statement kind");
  }
}

function buildUnits(ast: ParseResult["ast"]) {
  const units = new Map<string, UnitSnapshot>();
  const graph = ast.graph;

  if (graph === null) return units;

  const visit = (
    statements: readonly Statement[],
    prefix: readonly number[],
  ) => {
    for (const [index, statement] of statements.entries()) {
      const path = [...prefix, index].join(".");

      units.set(path, {
        path,
        statement,
        semanticKey: semanticKeyOf(statement),
        topologyKey: topologyKeyOf(statement, path),
        span: statement.span,
      });

      if (statement.kind === "group") visit(statement.body, [...prefix, index]);
    }
  };

  visit(graph.body, []);

  return units;
}

function topologyOf(units: ReadonlyMap<string, UnitSnapshot>) {
  return [...units.values()].map((unit) => unit.topologyKey).join("\n");
}

function sameSemanticUnits(
  previous: ReadonlyMap<string, UnitSnapshot>,
  next: ReadonlyMap<string, UnitSnapshot>,
) {
  if (previous.size !== next.size) return false;

  for (const [path, unit] of previous) {
    const candidate = next.get(path);

    if (candidate === undefined) return false;

    if (candidate.semanticKey !== unit.semanticKey) return false;
  }

  return true;
}

function changedPaths(
  previous: ReadonlyMap<string, UnitSnapshot>,
  next: ReadonlyMap<string, UnitSnapshot>,
) {
  const result: string[] = [];

  for (const [path, unit] of next) {
    const before = previous.get(path);

    if (before === undefined || before.semanticKey !== unit.semanticKey) {
      result.push(path);
    }
  }

  return result;
}

function buildIdMaps(
  units: ReadonlyMap<string, UnitSnapshot>,
  locations: ReadonlyMap<Id, SourceLocation>,
) {
  const pathBySpan = new Map<string, string>();

  for (const unit of units.values()) {
    pathBySpan.set(spanKey(unit.statement.span), unit.path);
  }

  const elementIds = new Map<string, string>();
  const relationshipIds = new Map<string, string[]>();

  for (const location of locations.values()) {
    if (location.statementSpan === undefined) continue;

    const path = pathBySpan.get(spanKey(location.statementSpan));

    if (path === undefined) continue;

    if (location.kind === "element") {
      elementIds.set(path, location.id);
    } else {
      const ids = relationshipIds.get(path);

      if (ids === undefined) relationshipIds.set(path, [location.id]);
      else ids.push(location.id);
    }
  }

  return { elementIds, relationshipIds } satisfies IdMaps;
}

function buildAnnotations(
  units: ReadonlyMap<string, UnitSnapshot>,
  ids: IdMaps,
) {
  const annotations: Annotation[] = [];

  for (const unit of units.values()) {
    const statement = unit.statement;
    let target: string | undefined;

    if (statement.kind === "node" || statement.kind === "group") {
      target = ids.elementIds.get(unit.path);
    } else if (statement.kind === "edge" && statement.alias !== undefined) {
      target = ids.relationshipIds.get(unit.path)?.[0];
    } else {
      continue;
    }

    if (target === undefined) return null;

    for (const [index, meta] of statement.metadata.entries()) {
      annotations.push({
        id: `~ann:${target}#${index}`,
        type: "core:annotation",
        targets: [elementRef(DEFAULT_MODEL_ID, target)],
        body: {
          type: "text",
          value: meta.value === undefined ? "" : valueToString(meta.value),
        },
        motivation: meta.name,
      });
    }
  }

  return annotations;
}

function diagnosticsKey(diagnostics: readonly Diagnostic[]) {
  return diagnostics
    .map(
      (diagnostic) =>
        `${diagnostic.code}|${diagnostic.severity}|${diagnostic.message}|${diagnostic.path ?? ""}|${(
          diagnostic.related ?? []
        )
          .map((related) => `${related.message}|${related.path ?? ""}`)
          .join("~")}`,
    )
    .join("\n");
}

function spanKey(span: SourceSpan) {
  return `${span.start}:${span.end}`;
}

export const sessionSyntax = {
  buildUnits,
  topologyOf,
  sameSemanticUnits,
  changedPaths,
  buildIdMaps,
  buildAnnotations,
  diagnosticsKey,
  spanKey,
};
