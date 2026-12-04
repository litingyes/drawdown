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
  type TextChange,
} from "@drawdown/language";
import { type ThemeSpec } from "@drawdown/theme";
import { extractExplicitId } from "../draft.ts";
import { siteKeyOf } from "../graph/keys.ts";
import { type ResolutionGraph, type SiteRecord } from "../graph/types.ts";
import { propertyRecord } from "../properties.ts";
import { type ViewSpec } from "../resolver.ts";
import { type ReferenceLocation, type SourceLocation } from "../source-map.ts";
import { mapSpan, spanKey } from "./span.ts";

export interface UnitSnapshot {
  readonly id: string;
  readonly path: string;
  readonly scopePath: readonly string[];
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
  readonly themes: readonly ThemeSpec[];
  readonly imports: readonly string[];
  readonly parseDiagnostics: readonly Diagnostic[];
  readonly resolvedDiagnostics: readonly Diagnostic[];
  readonly validatedDiagnostics: readonly Diagnostic[];
  readonly units: ReadonlyMap<string, UnitSnapshot>;
  readonly topology: string;
  readonly ids: IdMaps;
  readonly sites: ReadonlyMap<string, SiteRecord>;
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
    case "chain":
      return `${siteKeyOf(statement)}|${path}`;
    case "view":
    case "theme":
    case "import":
      return `${statement.kind}|${path}|${semanticKeyOf(statement)}`;
    default:
      throw new Error("unreachable statement kind");
  }
}

function buildUnits(
  ast: ParseResult["ast"],
  previous?: ReadonlyMap<string, UnitSnapshot>,
  change?: TextChange,
) {
  const units = new Map<string, UnitSnapshot>();
  const graph = ast.graph;

  if (graph === null) return units;

  const matched = matchedUnitIds(previous, change);
  let sequence = nextSequence(previous);

  const visit = (
    statements: readonly Statement[],
    prefix: readonly number[],
    scopePath: readonly string[],
  ) => {
    for (const [index, statement] of statements.entries()) {
      const path = [...prefix, index].join(".");
      const key = spanKey(statement.span);
      const previousId = matched?.get(key);
      const id = previousId ?? `u${sequence++}`;

      if (previousId !== undefined) matched?.delete(key);

      units.set(path, {
        id,
        path,
        scopePath,
        statement,
        semanticKey: semanticKeyOf(statement),
        topologyKey: topologyKeyOf(statement, path),
        span: statement.span,
      });

      if (statement.kind === "group") {
        visit(
          statement.body,
          [...prefix, index],
          [...scopePath, statement.alias],
        );
      }
    }
  };

  visit(graph.body, [], []);

  return units;
}

function matchedUnitIds(
  previous: ReadonlyMap<string, UnitSnapshot> | undefined,
  change: TextChange | undefined,
) {
  if (previous === undefined || change === undefined) return undefined;

  const matched = new Map<string, string>();
  const ambiguous = new Set<string>();

  for (const unit of previous.values()) {
    const key = spanKey(mapSpan(unit.statement.span, change));

    if (matched.has(key)) {
      ambiguous.add(key);

      continue;
    }

    if (!ambiguous.has(key)) matched.set(key, unit.id);
  }

  for (const key of ambiguous) matched.delete(key);

  return matched;
}

function nextSequence(previous: ReadonlyMap<string, UnitSnapshot> | undefined) {
  if (previous === undefined) return 0;

  let sequence = 0;

  for (const unit of previous.values()) {
    const value = Number(unit.id.slice(1));

    if (Number.isInteger(value) && value >= sequence) sequence = value + 1;
  }

  return sequence;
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

function sitesByUnit(
  graph: ResolutionGraph | undefined,
  units: ReadonlyMap<string, UnitSnapshot>,
) {
  const sites = new Map<string, SiteRecord>();

  if (graph === undefined) return sites;

  const unitBySpan = new Map<string, string>();

  for (const unit of units.values()) {
    unitBySpan.set(spanKey(unit.statement.span), unit.id);
  }

  for (const site of graph.sites) {
    const id = unitBySpan.get(spanKey(site.span));

    if (id !== undefined) sites.set(id, site.record);
  }

  return sites;
}

function pruneSites(
  sites: ReadonlyMap<string, SiteRecord>,
  units: ReadonlyMap<string, UnitSnapshot>,
) {
  const ids = new Set([...units.values()].map((unit) => unit.id));
  const pruned = new Map<string, SiteRecord>();

  for (const [id, site] of sites) {
    if (ids.has(id)) pruned.set(id, site);
  }

  return pruned;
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
  sitesByUnit,
  pruneSites,
};
