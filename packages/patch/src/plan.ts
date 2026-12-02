import { type Element, type Id, type SemanticDocument } from "@drawdown/core";
import { type CompileResult } from "@drawdown/compiler";
import { type Statement } from "@drawdown/language";
import { UnsupportedPatch } from "./errors.ts";
import { isIdentifier, isReservedAlias, toAlias } from "./render/syntax.ts";

export interface PlannedElement {
  readonly alias: string;
  readonly scope: readonly string[];
}

export type Plan = ReadonlyMap<Id, PlannedElement>;

/**
 * Choose aliases and scopes for elements added by the operation batch.
 *
 * New relationships never get an alias: they are written as anonymous edges
 * with an explicit `id`, so no new symbol can shadow an existing reference.
 */
export function planAddedElements(
  added: readonly Element[],
  after: SemanticDocument,
  compiled: CompileResult,
  modelId: string,
) {
  const afterModel = after.models[modelId];

  if (!afterModel) {
    throw new UnsupportedPatch(`model \`${modelId}\` does not exist`);
  }

  const used = new Map<string, Set<string>>();

  const aliasesIn = (scope: readonly string[]) => {
    const key = scope.join(".");
    let set = used.get(key);

    if (!set) {
      set = new Set();

      used.set(key, set);
    }

    return set;
  };

  for (const location of compiled.locations.values()) {
    if (location.alias.length > 0) {
      aliasesIn(location.scope).add(location.alias);
    }
  }

  const reserved = new Set<string>();

  collectSingleNameRefs(compiled.ast.graph?.body ?? [], reserved);

  const addedById = new Map(added.map((element) => [element.id, element]));
  const planned = new Map<Id, PlannedElement>();
  const visiting = new Set<Id>();

  const plan: (element: Element) => PlannedElement = (element) => {
    const existing = planned.get(element.id);

    if (existing) return existing;

    if (visiting.has(element.id)) {
      throw new UnsupportedPatch(`containment cycle at \`${element.id}\``);
    }

    visiting.add(element.id);

    const parentId = element.parent?.elementId;
    let scope: readonly string[] = [];

    if (parentId !== undefined) {
      const addedParent = addedById.get(parentId);

      if (addedParent) {
        if (addedParent.type !== "graph:group") {
          throw new UnsupportedPatch(`parent \`${parentId}\` is not a group`);
        }

        const parentPlan = plan(addedParent);

        scope = [...parentPlan.scope, parentPlan.alias];
      } else {
        const location = compiled.locations.get(parentId);
        const parentElement = afterModel.elements[parentId];

        if (
          !location ||
          location.kind !== "element" ||
          location.declarationKind !== "group" ||
          parentElement?.type !== "graph:group"
        ) {
          throw new UnsupportedPatch(
            `parent \`${parentId}\` is not a declared group`,
          );
        }

        scope = [...location.scope, location.alias];
      }
    }

    const candidates: string[] = [];

    if (isIdentifier(element.id) && !isReservedAlias(element.id)) {
      candidates.push(element.id);
    }

    candidates.push(toAlias(element.name ?? ""), "element");

    const alias = uniqueAlias(candidates, aliasesIn(scope), reserved);

    const result = { alias, scope };

    planned.set(element.id, result);

    aliasesIn(scope).add(alias);

    visiting.delete(element.id);

    return result;
  };

  for (const element of added) plan(element);

  return planned;
}

function uniqueAlias(
  candidates: readonly string[],
  used: ReadonlySet<string>,
  reserved: ReadonlySet<string>,
) {
  const available = (candidate: string) =>
    isIdentifier(candidate) &&
    !isReservedAlias(candidate) &&
    !used.has(candidate) &&
    !reserved.has(candidate);

  for (const candidate of candidates) {
    if (available(candidate)) return candidate;
  }

  const base = candidates[0] ?? "element";

  for (let index = 2; ; index += 1) {
    const candidate = `${base}${index}`;

    if (available(candidate)) return candidate;
  }
}

function collectSingleNameRefs(
  statements: readonly Statement[],
  target: Set<string>,
) {
  for (const statement of statements) {
    if (statement.kind === "edge") {
      addSingle(statement.from.parts, target);

      addSingle(statement.to.parts, target);
    } else if (statement.kind === "chain") {
      addSingle(statement.from.parts, target);

      for (const link of statement.links) addSingle(link.to.parts, target);
    } else if (statement.kind === "group") {
      collectSingleNameRefs(statement.body, target);
    }
  }
}

function addSingle(parts: readonly string[], target: Set<string>) {
  if (parts.length === 1) {
    const [part] = parts;

    if (part !== undefined) target.add(part);
  }
}
