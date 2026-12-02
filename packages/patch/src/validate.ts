import {
  type Annotation,
  type Element,
  type GraphModel,
  type Relationship,
  type SemanticDocument,
} from "@drawdown/core";
import { type CompileResult } from "@drawdown/compiler";
import { canonicalizeTypeRef } from "@drawdown/schema";
import { UnsupportedPatch } from "./errors.ts";
import { type DocumentDiff } from "./diff.ts";
import { type Plan } from "./plan.ts";
import { propertyProblem } from "./render/properties.ts";
import { operatorForRelationship } from "./render/relationship.ts";
import {
  isIdentifier,
  isReservedAlias,
  naturalId,
  typeRefSyntax,
} from "./render/syntax.ts";

const reject: (message: string) => never = (message) => {
  throw new UnsupportedPatch(message);
};

export function validateDiff(
  diff: DocumentDiff,
  after: SemanticDocument,
  plan: Plan,
  modelId: string,
  compiled: CompileResult,
) {
  const afterModel = after.models[modelId];

  if (!afterModel) {
    throw new UnsupportedPatch(`model \`${modelId}\` does not exist`);
  }

  for (const change of diff.updatedElements) {
    const { before, after: next } = change;

    if (
      (before.parent?.elementId ?? null) !== (next.parent?.elementId ?? null)
    ) {
      validateMove(next, diff, afterModel, compiled, reject);
    }

    if ((before.description ?? null) !== (next.description ?? null)) {
      reject(`the description of \`${next.id}\` has no text representation`);
    }

    if (before.type === "graph:group" || next.type === "graph:group") {
      if (before.type !== "graph:group" || next.type !== "graph:group") {
        reject(`changing \`${next.id}\` to or from a group is not supported`);
      }

      if (next.traits.length > 0) {
        reject(`group \`${next.id}\` cannot carry traits in text`);
      }

      if (Object.keys(next.properties).length > 0) {
        reject(`group \`${next.id}\` cannot carry properties in text`);
      }

      continue;
    }

    validateElementFields(next, reject);
  }

  for (const element of diff.addedElements) {
    if (element.description !== undefined) {
      reject(`the description of \`${element.id}\` has no text representation`);
    }

    if (element.type === "graph:group") {
      if (element.traits.length > 0) {
        reject(`group \`${element.id}\` cannot carry traits in text`);
      }

      if (Object.keys(element.properties).length > 0) {
        reject(`group \`${element.id}\` cannot carry properties in text`);
      }

      const planned = plan.get(element.id);

      if (!planned) {
        throw new UnsupportedPatch(
          `no alias was planned for \`${element.id}\``,
        );
      }

      if (element.id !== naturalId(planned.scope, planned.alias)) {
        reject(`a new group cannot persist the explicit id \`${element.id}\``);
      }
    } else {
      validateElementFields(element, reject);
    }

    const parentId = element.parent?.elementId;

    if (parentId !== undefined) {
      const parent = afterModel.elements[parentId];

      if (parent?.type !== "graph:group") {
        reject(`parent \`${parentId}\` is not a group`);
      }
    }
  }

  for (const relationship of diff.addedRelationships) {
    validateRelationship(relationship, afterModel.elements, modelId, reject);
  }

  for (const change of diff.updatedRelationships) {
    validateRelationship(change.after, afterModel.elements, modelId, reject);
  }

  for (const element of diff.removedElements) {
    const promoted = Object.values(afterModel.elements).some(
      (child) => child.parent?.elementId === element.id,
    );

    if (promoted) {
      reject(
        `removing \`${element.id}\` would promote its surviving children; remove them first`,
      );
    }
  }
}

export function validateAnnotations(
  added: readonly Annotation[],
  missing: readonly Annotation[],
  after: SemanticDocument,
  modelId: string,
  compiled: CompileResult,
) {
  const afterModel = after.models[modelId];

  if (!afterModel) {
    throw new UnsupportedPatch(`model \`${modelId}\` does not exist`);
  }

  for (const annotation of missing) {
    const alive = annotation.targets.some(
      (target) =>
        afterModel.elements[target.elementId] !== undefined ||
        afterModel.relationships[target.elementId] !== undefined,
    );

    if (alive) {
      reject(
        `removing annotation \`${annotation.id}\` from a surviving object has no text form`,
      );
    }
  }

  for (const annotation of added) {
    if (annotation.targets.length !== 1) {
      reject(
        `annotation \`${annotation.id}\` needs exactly one target to be written as text`,
      );
    }

    const target = annotation.targets[0];

    if (!target) {
      reject(`annotation \`${annotation.id}\` has no target`);
    }

    if (target.modelId !== modelId) {
      reject(
        `annotation \`${annotation.id}\` targets another model, which text cannot express`,
      );
    }

    if (afterModel.relationships[target.elementId]) {
      reject(
        `annotating relationship \`${target.elementId}\` is not supported yet`,
      );
    }

    if (!afterModel.elements[target.elementId]) {
      reject(`annotation target \`${target.elementId}\` does not exist`);
    }

    if (canonicalizeTypeRef(annotation.type) !== "core:annotation") {
      reject(
        `annotation type \`${annotation.type}\` cannot be written as text`,
      );
    }

    const motivation = annotation.motivation;

    if (
      motivation === undefined ||
      !isIdentifier(motivation) ||
      isReservedAlias(motivation)
    ) {
      reject(
        `annotation \`${annotation.id}\` needs a motivation that is a plain identifier`,
      );
    }

    const body = annotation.body;

    if (body?.type !== "text" || typeof body.value !== "string") {
      reject(`annotation \`${annotation.id}\` can only carry a text body`);
    }

    const location = compiled.locations.get(target.elementId);

    if (location === undefined) continue;

    if (
      location.kind !== "element" ||
      location.declarationKind === "implicit" ||
      location.statementSpan === undefined
    ) {
      reject(
        `annotation target \`${target.elementId}\` has no declaration to attach to`,
      );
    }
  }
}

function validateMove(
  element: Element,
  diff: DocumentDiff,
  afterModel: GraphModel,
  compiled: CompileResult,
  unsupported: (message: string) => never,
) {
  if (element.type === "graph:group") {
    unsupported(
      `moving group \`${element.id}\` is not supported: a group declaration cannot persist an explicit id`,
    );
  }

  const location = compiled.locations.get(element.id);

  if (
    !location ||
    location.kind !== "element" ||
    location.declarationKind === "implicit" ||
    location.statementSpan === undefined
  ) {
    unsupported(`moving \`${element.id}\` needs a declaration to move`);
  }

  const parentId = element.parent?.elementId ?? null;

  if (parentId !== null) {
    if (diff.addedElements.some((added) => added.id === parentId)) {
      unsupported(
        `moving \`${element.id}\` into \`${parentId}\` added by the same batch is not supported yet`,
      );
    }

    if (afterModel.elements[parentId]?.type !== "graph:group") {
      unsupported(`parent \`${parentId}\` is not a group`);
    }
  }

  const children = Object.values(afterModel.elements).filter(
    (child) => child.parent?.elementId === element.id,
  );

  if (children.length > 0) {
    unsupported(
      `moving \`${element.id}\` would keep ${children.length} child element(s) in place; move them first`,
    );
  }
}

function validateElementFields(
  element: Element,
  unsupported: (message: string) => never,
) {
  if ("id" in element.properties) {
    unsupported(`the reserved property \`id\` must be set through identity`);
  }

  if (typeRefSyntax(element.type) === undefined) {
    unsupported(`type \`${element.type}\` cannot be written as text`);
  }

  for (const trait of element.traits) {
    if (typeRefSyntax(trait) === undefined) {
      unsupported(`trait \`${trait}\` cannot be written as text`);
    }
  }

  const problem = propertyProblem(element.properties);

  if (problem !== undefined) unsupported(problem);
}

function validateRelationship(
  relationship: Relationship,
  elements: Readonly<Record<string, Element>>,
  modelId: string,
  unsupported: (message: string) => never,
) {
  if (relationship.ends.length !== 2) {
    unsupported(
      `relationship \`${relationship.id}\` must have exactly two ends`,
    );
  }

  if ("id" in relationship.properties) {
    unsupported(`the reserved property \`id\` must be set through identity`);
  }

  const endpoints = operatorForRelationship(relationship);

  if (!endpoints) {
    unsupported(
      `relationship \`${relationship.id}\` cannot be expressed with the built-in edge operators`,
    );
  }

  for (const end of relationship.ends) {
    if (end.ref.modelId !== modelId) {
      unsupported(
        `relationship \`${relationship.id}\` crosses models, which text cannot express`,
      );
    }

    if (!elements[end.ref.elementId]) {
      unsupported(
        `relationship \`${relationship.id}\` points at missing element \`${end.ref.elementId}\``,
      );
    }
  }

  for (const trait of relationship.traits) {
    if (typeRefSyntax(trait) === undefined) {
      unsupported(`trait \`${trait}\` cannot be written as text`);
    }
  }

  const problem = propertyProblem(relationship.properties);

  if (problem !== undefined) unsupported(problem);
}
