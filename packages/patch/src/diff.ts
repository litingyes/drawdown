import {
  DEFAULT_MODEL_ID,
  canonicalJson,
  type Element,
  type Relationship,
  type SemanticDocument,
} from "@drawdown/core";

export interface ElementChange {
  readonly before: Element;
  readonly after: Element;
}

export interface RelationshipChange {
  readonly before: Relationship;
  readonly after: Relationship;
}

export interface DocumentDiff {
  readonly addedElements: readonly Element[];
  readonly removedElements: readonly Element[];
  readonly updatedElements: readonly ElementChange[];
  readonly addedRelationships: readonly Relationship[];
  readonly removedRelationships: readonly Relationship[];
  readonly updatedRelationships: readonly RelationshipChange[];
}

export function diffDocuments(
  before: SemanticDocument,
  after: SemanticDocument,
  modelId = DEFAULT_MODEL_ID,
) {
  const beforeModel = before.models[modelId];
  const afterModel = after.models[modelId];

  if (!beforeModel || !afterModel) {
    return {
      addedElements: [],
      removedElements: [],
      updatedElements: [],
      addedRelationships: [],
      removedRelationships: [],
      updatedRelationships: [],
    } satisfies DocumentDiff;
  }

  const addedElements: Element[] = [];
  const removedElements: Element[] = [];
  const updatedElements: ElementChange[] = [];

  for (const [id, element] of Object.entries(afterModel.elements)) {
    const previous = beforeModel.elements[id];

    if (!previous) addedElements.push(element);
    else if (!same(previous, element)) {
      updatedElements.push({ before: previous, after: element });
    }
  }

  for (const [id, element] of Object.entries(beforeModel.elements)) {
    if (!afterModel.elements[id]) removedElements.push(element);
  }

  const addedRelationships: Relationship[] = [];
  const removedRelationships: Relationship[] = [];
  const updatedRelationships: RelationshipChange[] = [];

  for (const [id, relationship] of Object.entries(afterModel.relationships)) {
    const previous = beforeModel.relationships[id];

    if (!previous) addedRelationships.push(relationship);
    else if (!same(previous, relationship)) {
      updatedRelationships.push({ before: previous, after: relationship });
    }
  }

  for (const [id, relationship] of Object.entries(beforeModel.relationships)) {
    if (!afterModel.relationships[id]) removedRelationships.push(relationship);
  }

  return {
    addedElements: addedElements.toSorted(byId),
    removedElements: removedElements.toSorted(byId),
    updatedElements: updatedElements.toSorted((first, second) =>
      first.after.id.localeCompare(second.after.id),
    ),
    addedRelationships: addedRelationships.toSorted(byId),
    removedRelationships: removedRelationships.toSorted(byId),
    updatedRelationships: updatedRelationships.toSorted((first, second) =>
      first.after.id.localeCompare(second.after.id),
    ),
  } satisfies DocumentDiff;
}

/** Elements whose parent changed, in id order. */
export function movedElements(diff: DocumentDiff) {
  return diff.updatedElements
    .filter(
      (change) =>
        (change.before.parent?.elementId ?? null) !==
        (change.after.parent?.elementId ?? null),
    )
    .map((change) => change.after);
}

function same(first: unknown, second: unknown) {
  return canonicalJson(first) === canonicalJson(second);
}

function byId(first: { readonly id: string }, second: { readonly id: string }) {
  return first.id.localeCompare(second.id);
}
