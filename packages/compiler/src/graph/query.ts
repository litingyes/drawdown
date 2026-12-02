import {
  isResolvedReference,
  type DraftDocument,
  type Id,
} from "@drawdown/core";
import { type SourceLocation } from "../source-map.ts";

export interface SemanticGraph {
  dependenciesOf(id: Id): readonly Id[];
  dependentsOf(id: Id): readonly Id[];
  scopeOf(id: Id): readonly string[];
}

export function createSemanticGraph(
  draft: DraftDocument,
  locations: ReadonlyMap<Id, SourceLocation>,
) {
  const dependencies = new Map<Id, Set<Id>>();
  const dependents = new Map<Id, Set<Id>>();

  const add = (from: Id, to: Id) => {
    let forward = dependencies.get(from);

    if (forward === undefined) {
      forward = new Set();

      dependencies.set(from, forward);
    }

    forward.add(to);

    let reverse = dependents.get(to);

    if (reverse === undefined) {
      reverse = new Set();

      dependents.set(to, reverse);
    }

    reverse.add(from);
  };

  for (const model of Object.values(draft.models)) {
    for (const element of Object.values(model.elements)) {
      const parent = element.parent;

      if (parent !== undefined && isResolvedReference(parent)) {
        add(element.id, parent.target.elementId);
      }
    }

    for (const relationship of Object.values(model.relationships)) {
      for (const end of relationship.ends) {
        if (isResolvedReference(end.ref)) {
          add(relationship.id, end.ref.target.elementId);
        }
      }
    }
  }

  for (const annotation of draft.annotations ?? []) {
    for (const target of annotation.targets) {
      add(annotation.id, target.elementId);
    }
  }

  return {
    dependenciesOf(id) {
      return [...(dependencies.get(id) ?? [])];
    },
    dependentsOf(id) {
      return [...(dependents.get(id) ?? [])];
    },
    scopeOf(id) {
      return locations.get(id)?.scope ?? [];
    },
  } satisfies SemanticGraph;
}
