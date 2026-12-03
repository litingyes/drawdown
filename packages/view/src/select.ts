import { type Element, type Id, type Relationship } from "@drawdown/core";
import { type ProjectOptions, type ViewSelector } from "./options.ts";

/**
 * Compute the selected element ids. A match contributes its subtree, ancestors
 * are added for structural frames, and exclusion is applied last.
 */
export function selectElementIds(
  elements: readonly Element[],
  parentById: ReadonlyMap<Id, Id>,
  childrenById: ReadonlyMap<Id, Id[]>,
  options: ProjectOptions,
) {
  const selected = new Set<Id>();

  if (options.include === undefined) {
    for (const element of elements) selected.add(element.id);
  } else {
    for (const selector of options.include) {
      for (const element of elements) {
        if (matchesElement(element, selector)) {
          addSubtree(element.id, childrenById, selected);
        }
      }
    }
  }

  const ancestors = new Set<Id>();

  for (const id of selected) {
    const seen = new Set<Id>([id]);
    let parent = parentById.get(id);

    while (parent !== undefined && !seen.has(parent)) {
      seen.add(parent);

      ancestors.add(parent);

      parent = parentById.get(parent);
    }
  }

  for (const id of ancestors) selected.add(id);

  const excluded = new Set<Id>();

  for (const selector of options.exclude ?? []) {
    for (const element of elements) {
      if (matchesElement(element, selector)) {
        addSubtree(element.id, childrenById, excluded);
      }
    }
  }

  for (const id of excluded) selected.delete(id);

  return selected;
}

/** Remove relationships matched by any exclusion selector. */
export function excludedRelationshipIds(
  relationships: readonly Relationship[],
  selectors: readonly ViewSelector[],
) {
  const excluded = new Set<Id>();

  if (selectors.length === 0) return excluded;

  for (const relationship of relationships) {
    for (const selector of selectors) {
      if (matchesRelationship(relationship, selector)) {
        excluded.add(relationship.id);

        break;
      }
    }
  }

  return excluded;
}

/** The root and every descendant, used to expand a view-group container. */
export function subtreeIds(root: Id, childrenById: ReadonlyMap<Id, Id[]>) {
  const ids: Id[] = [];
  const stack: Id[] = [root];
  const seen = new Set<Id>();

  while (stack.length > 0) {
    const id = stack.pop()!;

    if (seen.has(id)) continue;

    seen.add(id);

    ids.push(id);

    const children = childrenById.get(id);

    if (children !== undefined) stack.push(...children);
  }

  return ids;
}

function addSubtree(
  root: Id,
  childrenById: ReadonlyMap<Id, Id[]>,
  target: Set<Id>,
) {
  const stack: Id[] = [root];
  const seen = new Set<Id>();

  while (stack.length > 0) {
    const id = stack.pop()!;

    if (seen.has(id)) continue;

    seen.add(id);

    target.add(id);

    const children = childrenById.get(id);

    if (children !== undefined) stack.push(...children);
  }
}

function matchesElement(element: Element, selector: ViewSelector) {
  switch (selector.kind) {
    case "type":
      return element.type === selector.value;
    case "trait":
      return element.traits.includes(selector.value);
    case "id":
    case "group":
      return element.id === selector.value;
    default:
      return false;
  }
}

function matchesRelationship(
  relationship: Relationship,
  selector: ViewSelector,
) {
  switch (selector.kind) {
    case "type":
      return relationship.type === selector.value;
    case "trait":
      return relationship.traits.includes(selector.value);
    case "id":
    case "group":
      return relationship.id === selector.value;
    default:
      return false;
  }
}
