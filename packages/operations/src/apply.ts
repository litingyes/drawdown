import {
  DEFAULT_MODEL_ID,
  DIAGNOSTIC_CODES,
  type Annotation,
  type Element,
  type ElementRef,
  type Relationship,
  type SemanticDocument,
} from "@drawdown/core";
import { removeAnnotationsFor } from "./annotations.ts";
import { computeRevision } from "./revision.ts";
import {
  type ApplyOptions,
  type ElementPatch,
  type NewAnnotationInput,
  type NewElementInput,
  type NewRelationshipInput,
  type Operation,
  type RelationshipPatch,
} from "./ops.ts";

interface MutableDocument {
  formatVersion: string;
  documentId: string;
  models: Record<string, MutableModel>;
  annotations?: Annotation[];
}

interface MutableModel {
  kind: "graph";
  id: string;
  elements: Record<string, Element>;
  relationships: Record<string, Relationship>;
}

interface OperationContext {
  readonly document: MutableDocument;
  readonly model: MutableModel;
  readonly modelId: string;
  readonly diagnostics: { code: string; message: string }[];
  readonly nextId: (prefix: string) => string;
}

export function applyOperations(
  document: SemanticDocument,
  operations: readonly Operation[],
  options: ApplyOptions = {},
) {
  const currentRevision = computeRevision(document);

  if (
    options.baseRevision !== undefined &&
    options.baseRevision !== currentRevision
  ) {
    return {
      status: "conflict",
      document,
      revision: currentRevision,
      diagnostics: [
        {
          code: DIAGNOSTIC_CODES.revisionConflict,
          message: `document revision is ${currentRevision}, expected ${options.baseRevision}`,
        },
      ],
    };
  }

  const clone = structuredClone(document) as unknown as MutableDocument;
  const modelId = options.modelId ?? DEFAULT_MODEL_ID;
  const model = clone.models[modelId];
  const diagnostics: { code: string; message: string }[] = [];

  if (!model) {
    diagnostics.push({
      code: DIAGNOSTIC_CODES.invalidOperation,
      message: `model \`${modelId}\` does not exist`,
    });

    return {
      status: "invalid",
      document: clone,
      revision: currentRevision,
      diagnostics,
    };
  }

  let counter =
    Object.keys(model.elements).length +
    Object.keys(model.relationships).length;

  const nextId = (prefix: string) => {
    let candidate = "";

    do {
      counter += 1;

      candidate = `${prefix}:${counter}`;
    } while (model.elements[candidate] ?? model.relationships[candidate]);

    return candidate;
  };

  const context: OperationContext = {
    document: clone,
    model,
    modelId,
    diagnostics,
    nextId,
  };

  for (const operation of operations) applyOperation(context, operation);

  const nextDocument = clone as unknown as SemanticDocument;

  return {
    status: diagnostics.length === 0 ? "applied" : "invalid",
    document: nextDocument,
    revision: computeRevision(nextDocument),
    diagnostics,
  };
}

function applyOperation(context: OperationContext, operation: Operation): void {
  switch (operation.op) {
    case "addElement":
      addElement(context, operation.element);

      break;
    case "updateElement":
      updateElement(context, operation.id, operation.patch);

      break;
    case "removeElement":
      removeElement(context, operation.id, operation.force ?? false);

      break;
    case "moveElement":
      moveElement(context, operation.id, operation.parentId);

      break;
    case "addRelationship":
      addRelationship(context, operation.relationship);

      break;
    case "updateRelationship":
      updateRelationship(context, operation.id, operation.patch);

      break;
    case "removeRelationship":
      removeRelationship(context, operation.id);

      break;
    case "annotate":
      annotate(context, operation.annotation);

      break;
    case "transaction":
      for (const nested of operation.operations)
        applyOperation(context, nested);

      break;
  }
}

function addElement(context: OperationContext, input: NewElementInput) {
  const { model, diagnostics } = context;
  const id = input.id ?? context.nextId("~el");

  if (model.elements[id] ?? model.relationships[id]) {
    diagnostics.push({
      code: DIAGNOSTIC_CODES.duplicateId,
      message: `duplicate id \`${id}\``,
    });

    return;
  }

  const parentId = input.parentId ?? null;

  if (parentId !== null && !model.elements[parentId]) {
    diagnostics.push({
      code: DIAGNOSTIC_CODES.unresolvedReference,
      message: `parent \`${parentId}\` does not exist`,
    });

    return;
  }

  const element: Element = {
    kind: "element",
    id,
    type: input.type ?? "graph:node",
    ...(input.name === undefined ? {} : { name: input.name }),
    ...(input.description === undefined
      ? {}
      : { description: input.description }),
    traits: [...(input.traits ?? [])],
    properties: { ...input.properties },
    ...(parentId === null
      ? {}
      : { parent: { modelId: context.modelId, elementId: parentId } }),
  };

  model.elements[id] = element;
}

function updateElement(
  context: OperationContext,
  id: string,
  patch: ElementPatch,
) {
  const existing = context.model.elements[id];

  if (!existing) {
    context.diagnostics.push({
      code: DIAGNOSTIC_CODES.invalidOperation,
      message: `element \`${id}\` does not exist`,
    });

    return;
  }

  const next: Element = {
    ...existing,
    ...(patch.type === undefined ? {} : { type: patch.type }),
    ...(patch.name === undefined ? {} : { name: patch.name }),
    ...(patch.description === undefined
      ? {}
      : patch.description === null
        ? { description: undefined }
        : { description: patch.description }),
    ...(patch.traits === undefined ? {} : { traits: [...patch.traits] }),
    ...(patch.properties === undefined
      ? {}
      : { properties: { ...patch.properties } }),
  };

  context.model.elements[id] = next;
}

function removeElement(context: OperationContext, id: string, force: boolean) {
  const { model, diagnostics } = context;
  const existing = model.elements[id];

  if (!existing) {
    diagnostics.push({
      code: DIAGNOSTIC_CODES.invalidOperation,
      message: `element \`${id}\` does not exist`,
    });

    return;
  }

  const children = Object.values(model.elements).filter(
    (element) => element.parent?.elementId === id,
  );

  if (children.length > 0 && !force) {
    diagnostics.push({
      code: DIAGNOSTIC_CODES.elementInUse,
      message: `element \`${id}\` has ${children.length} child element(s); pass force to remove it`,
    });

    return;
  }

  for (const child of children) {
    model.elements[child.id] = withParent(child, existing.parent);
  }

  const removedIds = new Set<string>([id]);

  for (const [relationshipId, relationship] of Object.entries(
    model.relationships,
  )) {
    if (relationship.ends.some((end) => end.ref.elementId === id)) {
      removedIds.add(relationshipId);

      delete model.relationships[relationshipId];
    }
  }

  removeAnnotationsFor(context.document, removedIds);

  delete model.elements[id];
}

function moveElement(
  context: OperationContext,
  id: string,
  parentId: string | null,
) {
  const { model, diagnostics } = context;
  const existing = model.elements[id];

  if (!existing) {
    diagnostics.push({
      code: DIAGNOSTIC_CODES.invalidOperation,
      message: `element \`${id}\` does not exist`,
    });

    return;
  }

  if (parentId === null) {
    model.elements[id] = withoutParent(existing);

    return;
  }

  if (parentId === id) {
    diagnostics.push({
      code: DIAGNOSTIC_CODES.containmentCycle,
      message: `element \`${id}\` cannot contain itself`,
    });

    return;
  }

  if (!model.elements[parentId]) {
    diagnostics.push({
      code: DIAGNOSTIC_CODES.unresolvedReference,
      message: `parent \`${parentId}\` does not exist`,
    });

    return;
  }

  let current: Element | undefined = model.elements[parentId];

  while (current) {
    if (current.id === id) {
      diagnostics.push({
        code: DIAGNOSTIC_CODES.containmentCycle,
        message: `moving \`${id}\` under \`${parentId}\` would create a cycle`,
      });

      return;
    }

    const ancestorId: string | undefined = current.parent?.elementId;

    current = ancestorId === undefined ? undefined : model.elements[ancestorId];
  }

  model.elements[id] = withParent(existing, {
    modelId: context.modelId,
    elementId: parentId,
  });
}

function addRelationship(
  context: OperationContext,
  input: NewRelationshipInput,
) {
  const { model, diagnostics } = context;

  if (input.ends.length !== 2) {
    diagnostics.push({
      code: DIAGNOSTIC_CODES.invalidRelationship,
      message: "a relationship must have exactly two ends",
    });

    return;
  }

  for (const end of input.ends) {
    if (!model.elements[end.elementId]) {
      diagnostics.push({
        code: DIAGNOSTIC_CODES.unresolvedReference,
        message: `relationship end \`${end.elementId}\` does not exist`,
      });

      return;
    }
  }

  const id = input.id ?? context.nextId("~rel");

  if (model.elements[id] ?? model.relationships[id]) {
    diagnostics.push({
      code: DIAGNOSTIC_CODES.duplicateId,
      message: `duplicate id \`${id}\``,
    });

    return;
  }

  const relationship: Relationship = {
    kind: "relationship",
    id,
    type: input.type ?? "graph:directed-edge",
    ...(input.name === undefined ? {} : { name: input.name }),
    traits: [...(input.traits ?? [])],
    properties: { ...input.properties },
    ends: input.ends.map((end) => ({
      role: end.role,
      ref: { modelId: context.modelId, elementId: end.elementId },
    })),
  };

  model.relationships[id] = relationship;
}

function updateRelationship(
  context: OperationContext,
  id: string,
  patch: RelationshipPatch,
) {
  const existing = context.model.relationships[id];

  if (!existing) {
    context.diagnostics.push({
      code: DIAGNOSTIC_CODES.invalidOperation,
      message: `relationship \`${id}\` does not exist`,
    });

    return;
  }

  const next: Relationship = {
    ...existing,
    ...(patch.type === undefined ? {} : { type: patch.type }),
    ...(patch.name === undefined
      ? {}
      : patch.name === null
        ? { name: undefined }
        : { name: patch.name }),
    ...(patch.traits === undefined ? {} : { traits: [...patch.traits] }),
    ...(patch.properties === undefined
      ? {}
      : { properties: { ...patch.properties } }),
  };

  context.model.relationships[id] = next;
}

function removeRelationship(context: OperationContext, id: string) {
  if (!context.model.relationships[id]) {
    context.diagnostics.push({
      code: DIAGNOSTIC_CODES.invalidOperation,
      message: `relationship \`${id}\` does not exist`,
    });

    return;
  }

  delete context.model.relationships[id];

  removeAnnotationsFor(context.document, new Set([id]));
}

function annotate(context: OperationContext, input: NewAnnotationInput) {
  for (const targetId of input.targetIds) {
    if (!context.model.elements[targetId]) {
      context.diagnostics.push({
        code: DIAGNOSTIC_CODES.unresolvedReference,
        message: `annotation target \`${targetId}\` does not exist`,
      });

      return;
    }
  }

  const annotations = context.document.annotations ?? [];

  const annotation: Annotation = {
    id: input.id ?? `~ann:${annotations.length + 1}`,
    type: input.type ?? "core:annotation",
    targets: input.targetIds.map((elementId) => ({
      modelId: context.modelId,
      elementId,
    })),
    ...(input.text === undefined
      ? {}
      : { body: { type: "text", value: input.text } }),
    ...(input.motivation === undefined ? {} : { motivation: input.motivation }),
  };

  context.document.annotations = [...annotations, annotation];
}

function withParent(element: Element, parent: ElementRef | undefined) {
  return {
    ...element,
    ...(parent === undefined ? { parent: undefined } : { parent }),
  };
}

function withoutParent(element: Element) {
  return { ...element, parent: undefined };
}
