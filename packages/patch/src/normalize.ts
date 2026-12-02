import {
  type Element,
  type Id,
  type Relationship,
  type SemanticDocument,
} from "@drawdown/core";
import { type CompileResult } from "@drawdown/compiler";
import { canonicalizeTypeRef } from "@drawdown/schema";
import { type Plan } from "./plan.ts";

/**
 * Bring the operation result into the shape that text can reproduce.
 *
 * - implicit elements with no remaining reference disappear, because text
 *   cannot declare an element that no statement mentions;
 * - new elements always have a name (their alias);
 * - type and trait references are canonicalized;
 * - an annotation body is always text, because `@name(value)` cannot express
 *   anything else; a missing body becomes an empty one;
 * - an empty annotation list is omitted, matching the compiler.
 */
export function normalizeDocument(
  after: SemanticDocument,
  compiled: CompileResult,
  plan: Plan,
  modelId: string,
) {
  const model = after.models[modelId];

  if (!model) return after;

  const referenced = new Set<Id>();

  for (const relationship of Object.values(model.relationships)) {
    for (const end of relationship.ends) referenced.add(end.ref.elementId);
  }

  for (const element of Object.values(model.elements)) {
    if (element.parent) referenced.add(element.parent.elementId);
  }

  for (const annotation of after.annotations ?? []) {
    for (const target of annotation.targets) referenced.add(target.elementId);
  }

  const elements: Record<Id, Element> = {};

  for (const [id, element] of Object.entries(model.elements)) {
    const location = compiled.locations.get(id);

    if (location?.declarationKind === "implicit" && !referenced.has(id)) {
      continue;
    }

    const planned = plan.get(id);
    const alias = planned?.alias ?? location?.alias;

    const name =
      element.name === undefined && alias !== undefined ? alias : element.name;

    elements[id] = {
      ...element,
      type: canonicalizeTypeRef(element.type),
      ...(name === undefined ? {} : { name }),
      traits: element.traits.map((trait) => canonicalizeTypeRef(trait)),
    };
  }

  const relationships: Record<Id, Relationship> = {};

  for (const [id, relationship] of Object.entries(model.relationships)) {
    relationships[id] = {
      ...relationship,
      type: canonicalizeTypeRef(relationship.type),
      traits: relationship.traits.map((trait) => canonicalizeTypeRef(trait)),
    };
  }

  const { annotations, ...rest } = after;

  const normalizedAnnotations = annotations?.map((annotation) => ({
    ...annotation,
    type: canonicalizeTypeRef(annotation.type),
    body: annotation.body ?? { type: "text" as const, value: "" },
  }));

  return {
    ...rest,
    ...(normalizedAnnotations && normalizedAnnotations.length > 0
      ? { annotations: normalizedAnnotations }
      : {}),
    models: {
      ...after.models,
      [modelId]: {
        ...model,
        elements,
        relationships,
      },
    },
  } satisfies SemanticDocument;
}
