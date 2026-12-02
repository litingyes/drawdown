import { type ParseResult, type Statement } from "@drawdown/language";
import { extractExplicitId } from "../draft.ts";
import { propertyRecord } from "../properties.ts";
import { siteKeyOf } from "../graph/keys.ts";
import { type LookupProbe, type SiteRecord } from "../graph/types.ts";
import { type SessionSnapshot, type UnitSnapshot } from "./syntax.ts";

type ReusePlan = WeakMap<Statement, SiteRecord>;

interface DeclaredScope {
  readonly symbols: Map<
    string,
    { readonly id: string; readonly kind: "element" | "relationship" }
  >;
  readonly children: Set<string>;
}

export function planAssembly(
  previous: SessionSnapshot,
  units: ReadonlyMap<string, UnitSnapshot>,
  parsed: ParseResult,
) {
  if (previous.state.status !== "valid") return null;

  if (previous.parseDiagnostics.length > 0) return null;

  if (previous.resolvedDiagnostics.length > 0) return null;

  if (parsed.diagnostics.length > 0) return null;

  if (parsed.ast.graph === null) return null;

  if (previous.sites.size === 0) return null;

  if (viewUnitsChanged(previous.units, units)) return null;

  const table = declaredTable(parsed);

  if (table === null) return null;

  const implicitCreators = new Map<string, string>();

  for (const [unitId, site] of previous.sites) {
    for (const implicit of site.implicits) {
      implicitCreators.set(implicit.id, unitId);
    }
  }

  const oldById = new Map<string, UnitSnapshot>();

  for (const unit of previous.units.values()) oldById.set(unit.id, unit);

  const candidates = new Map<
    string,
    {
      readonly unit: UnitSnapshot;
      readonly site: SiteRecord;
      readonly dependsOn: ReadonlySet<string>;
    }
  >();

  const assembledUnits = new Set<string>();

  for (const unit of units.values()) {
    const old = oldById.get(unit.id);

    if (old === undefined) {
      assembledUnits.add(unit.id);

      continue;
    }

    const statement = unit.statement;

    if (statement.kind !== "edge" && statement.kind !== "chain") {
      if (
        old.semanticKey !== unit.semanticKey ||
        old.scopePath.join(".") !== unit.scopePath.join(".")
      ) {
        assembledUnits.add(unit.id);
      }

      continue;
    }

    const site = previous.sites.get(unit.id);

    if (site === undefined) {
      assembledUnits.add(unit.id);

      continue;
    }

    if (
      site.scope !== unit.scopePath.join(".") ||
      site.key !== siteKeyOf(statement)
    ) {
      assembledUnits.add(unit.id);

      continue;
    }

    const dependsOn = new Set<string>();

    if (!probesMatch(site, table, implicitCreators, dependsOn)) {
      assembledUnits.add(unit.id);

      continue;
    }

    candidates.set(unit.id, { unit, site, dependsOn });
  }

  let changed = true;

  while (changed) {
    changed = false;

    for (const [unitId, candidate] of candidates) {
      for (const creator of candidate.dependsOn) {
        if (candidates.has(creator)) continue;

        candidates.delete(unitId);

        assembledUnits.add(unitId);

        changed = true;

        break;
      }
    }
  }

  if (candidates.size === 0) return null;

  const reuse: ReusePlan = new WeakMap();

  for (const candidate of candidates.values()) {
    reuse.set(candidate.unit.statement, candidate.site);
  }

  return { reuse, assembledUnits };
}

function declaredTable(parsed: ParseResult) {
  const table = new Map<string, DeclaredScope>();
  const claimed = new Set<string>();
  let invalid = false;

  const scopeAt = (path: string) => {
    const existing = table.get(path);

    if (existing !== undefined) return existing;

    const created: DeclaredScope = {
      symbols: new Map(),
      children: new Set(),
    };

    table.set(path, created);

    return created;
  };

  scopeAt("");

  const addSymbol = (
    scopePath: readonly string[],
    alias: string,
    id: string,
    kind: "element" | "relationship",
  ) => {
    const scope = scopeAt(scopePath.join("."));

    if (scope.symbols.has(alias) || claimed.has(id)) {
      invalid = true;

      return;
    }

    scope.symbols.set(alias, { id, kind });

    claimed.add(id);
  };

  const walk = (
    statements: readonly Statement[],
    scopePath: readonly string[],
  ) => {
    for (const statement of statements) {
      switch (statement.kind) {
        case "node": {
          const explicit = extractExplicitId(
            propertyRecord(statement.properties),
          );

          if (explicit.invalid !== undefined) {
            invalid = true;

            break;
          }

          addSymbol(
            scopePath,
            statement.alias,
            explicit.id ?? qualified(scopePath, statement.alias),
            "element",
          );

          break;
        }
        case "group": {
          addSymbol(
            scopePath,
            statement.alias,
            qualified(scopePath, statement.alias),
            "element",
          );

          scopeAt(scopePath.join(".")).children.add(statement.alias);

          const childPath = [...scopePath, statement.alias];

          scopeAt(childPath.join("."));

          walk(statement.body, childPath);

          break;
        }
        case "edge": {
          if (statement.alias === undefined) break;

          const explicit = extractExplicitId(
            propertyRecord(statement.properties),
          );

          if (explicit.invalid !== undefined) {
            invalid = true;

            break;
          }

          addSymbol(
            scopePath,
            statement.alias,
            explicit.id ?? qualified(scopePath, statement.alias),
            "relationship",
          );

          break;
        }
        case "chain":
        case "view":
        case "theme":
        case "import":
          break;
      }
    }
  };

  const graph = parsed.ast.graph;

  if (graph === null) return null;

  walk(graph.body, []);

  return invalid ? null : table;
}

function probesMatch(
  site: SiteRecord,
  table: ReadonlyMap<string, DeclaredScope>,
  implicitCreators: ReadonlyMap<string, string>,
  dependsOn: Set<string>,
) {
  for (const endpoint of site.endpoints) {
    for (const probe of endpoint.probes) {
      if (!probeMatches(probe, table, implicitCreators, dependsOn)) {
        return false;
      }
    }
  }

  return true;
}

function probeMatches(
  probe: LookupProbe,
  table: ReadonlyMap<string, DeclaredScope>,
  implicitCreators: ReadonlyMap<string, string>,
  dependsOn: Set<string>,
) {
  const scope = table.get(probe.scope);

  if (scope === undefined) return false;

  if (probe.kind === "child") {
    return scope.children.has(probe.name) === probe.found;
  }

  const symbol = scope.symbols.get(probe.name);

  if (!probe.found) return symbol === undefined;

  if (probe.implicit === true) {
    if (symbol !== undefined || probe.id === undefined) return false;

    const creator = implicitCreators.get(probe.id);

    if (creator === undefined) return false;

    dependsOn.add(creator);

    return true;
  }

  return (
    symbol !== undefined &&
    symbol.id === probe.id &&
    symbol.kind === probe.symbolKind
  );
}

function viewUnitsChanged(
  previous: ReadonlyMap<string, UnitSnapshot>,
  next: ReadonlyMap<string, UnitSnapshot>,
) {
  const before = specialUnits(previous);
  const after = specialUnits(next);

  if (before.length !== after.length) return true;

  return before.some((key, index) => key !== after[index]);
}

function specialUnits(units: ReadonlyMap<string, UnitSnapshot>) {
  const result: string[] = [];

  for (const unit of units.values()) {
    const statement = unit.statement;

    if (
      statement.kind === "view" ||
      statement.kind === "theme" ||
      statement.kind === "import"
    ) {
      result.push(
        `${statement.kind}|${unit.scopePath.join(".")}|${unit.semanticKey}`,
      );
    }
  }

  return result;
}

function qualified(scopePath: readonly string[], alias: string) {
  return [...scopePath, alias].join(".");
}
