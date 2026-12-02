import {
  type Element,
  type Id,
  type SemanticDocument,
  type SourceSpan,
} from "@drawdown/core";
import { type CompileResult } from "@drawdown/compiler";
import { type QualifiedName, type Statement } from "@drawdown/language";
import { UnsupportedPatch } from "./errors.ts";
import { isIdentifier, isReservedAlias, toAlias } from "./render/syntax.ts";

export interface PlannedElement {
  readonly alias: string;
  readonly scope: readonly string[];
}

export type Plan = ReadonlyMap<Id, PlannedElement>;

/**
 * Choose aliases and scopes for the elements whose declaration the projection
 * writes: newly added elements, and existing elements moved to a new container.
 *
 * New relationships never get an alias: they are written as anonymous edges
 * with an explicit `id`, so no new symbol can shadow an existing reference.
 *
 * A moved element prefers its current alias, because every reference to it is
 * rewritten anyway; the alias only changes when the target scope already uses
 * it. Identity survives through the explicit `id` the projection writes.
 */
export function planElements(
  added: readonly Element[],
  moved: readonly Element[],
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

  const nameTargets = collectSingleNameRefs(compiled);
  const reservedByElement = new Map<Id, ReadonlySet<string>>();

  const reservedFor: (id: Id) => ReadonlySet<string> = (id) => {
    const existing = reservedByElement.get(id);

    if (existing) return existing;

    const names = new Set<string>();

    for (const [name, targets] of nameTargets) {
      for (const target of targets) {
        if (target === id) continue;

        names.add(name);

        break;
      }
    }

    reservedByElement.set(id, names);

    return names;
  };

  const addedIds = new Set(added.map((element) => element.id));
  const movedIds = new Set(moved.map((element) => element.id));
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

    if (
      parentId !== undefined &&
      movedIds.has(element.id) &&
      addedIds.has(parentId)
    ) {
      throw new UnsupportedPatch(
        `moving \`${element.id}\` into \`${parentId}\` added by the same batch is not supported yet`,
      );
    }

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
    const previousAlias = compiled.locations.get(element.id)?.alias;

    if (previousAlias !== undefined && previousAlias.length > 0) {
      candidates.push(previousAlias);
    }

    if (isIdentifier(element.id) && !isReservedAlias(element.id)) {
      candidates.push(element.id);
    }

    candidates.push(toAlias(element.name ?? ""), "element");

    const alias = uniqueAlias(
      candidates,
      aliasesIn(scope),
      reservedFor(element.id),
    );

    const result = { alias, scope };

    planned.set(element.id, result);

    aliasesIn(scope).add(alias);

    visiting.delete(element.id);

    return result;
  };

  for (const element of added) plan(element);

  for (const element of moved) plan(element);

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

function collectSingleNameRefs(compiled: CompileResult) {
  const targetBySpan = new Map<string, Id>();

  for (const reference of compiled.references) {
    targetBySpan.set(spanKey(reference.span), reference.targetId);
  }

  const result = new Map<string, Set<Id>>();

  visit(compiled.ast.graph?.body ?? []);

  return result;

  function visit(statements: readonly Statement[]) {
    for (const statement of statements) {
      if (statement.kind === "edge") {
        note(statement.from);

        note(statement.to);
      } else if (statement.kind === "chain") {
        note(statement.from);

        for (const link of statement.links) note(link.to);
      } else if (statement.kind === "group") {
        visit(statement.body);
      }
    }
  }

  function note(name: QualifiedName) {
    if (name.parts.length !== 1) return;

    const targetId = targetBySpan.get(spanKey(name.span));
    const alias = name.parts[0];

    if (targetId === undefined || alias === undefined) return;

    const targets = result.get(alias);

    if (targets) targets.add(targetId);
    else result.set(alias, new Set([targetId]));
  }
}

function spanKey(span: SourceSpan) {
  return `${span.start}:${span.end}`;
}
