import {
  type Element,
  type Relationship,
  type SemanticDocument,
} from "@drawdown/core";
import { UnsupportedPatch } from "./errors.ts";
import { type DocumentDiff } from "./diff.ts";
import { type Plan } from "./plan.ts";
import { propertyProblem } from "./render/properties.ts";
import { operatorForRelationship } from "./render/relationship.ts";
import { naturalId, typeRefSyntax } from "./render/syntax.ts";

const reject: (message: string) => never = (message) => {
  throw new UnsupportedPatch(message);
};

export function validateDiff(
  diff: DocumentDiff,
  after: SemanticDocument,
  plan: Plan,
  modelId: string,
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
      reject(
        `moving element \`${next.id}\` between containers is not supported yet`,
      );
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
