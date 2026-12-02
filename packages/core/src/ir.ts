import { type Diagnostic } from "./diagnostics.ts";
import { type Value } from "./values.ts";

export type Id = string;

export type TypeRef = string;

export const FORMAT_VERSION = "0.1";

/** The single graph model V1 compiles to. Kept as an id for forward compatibility. */
export const DEFAULT_MODEL_ID = "main";
export const DEFAULT_DOCUMENT_ID = "document";

export interface ElementRef {
  readonly modelId: Id;
  readonly elementId: Id;
}

export function elementRef(modelId: Id, elementId: Id) {
  return { modelId, elementId };
}

export function sameElementRef(first: ElementRef, second: ElementRef) {
  return (
    first.modelId === second.modelId && first.elementId === second.elementId
  );
}

/** Everything that has an identity, a type, traits and properties. */
export interface Identified {
  readonly id: Id;
  readonly type: TypeRef;
  readonly name?: string;
  readonly description?: string;
  readonly traits: readonly TypeRef[];
  readonly properties: Readonly<Record<string, Value>>;
}

export interface Element extends Identified {
  readonly kind: "element";
  readonly parent?: ElementRef;
}

export interface RelationshipEnd {
  readonly role: string;
  readonly ref: ElementRef;
}

/**
 * Relationships are first-class objects: they have their own id, type,
 * traits, properties and an ordered list of ends. `source`/`target` are just
 * role names chosen by the graph vocabulary, not by the core.
 */
export interface Relationship extends Identified {
  readonly kind: "relationship";
  readonly ends: readonly RelationshipEnd[];
}

export interface GraphModel {
  readonly kind: "graph";
  readonly id: Id;
  readonly elements: Readonly<Record<Id, Element>>;
  readonly relationships: Readonly<Record<Id, Relationship>>;
}

export interface AnnotationBody {
  readonly type: "text" | "markdown";
  readonly value: string;
}

export interface Annotation {
  readonly id: Id;
  readonly type: TypeRef;
  readonly targets: readonly ElementRef[];
  readonly body?: AnnotationBody;
  readonly motivation?: string;
}

export interface SemanticDocument {
  readonly formatVersion: string;
  readonly documentId: Id;
  readonly models: Readonly<Record<Id, GraphModel>>;
  readonly annotations?: readonly Annotation[];
}

export type DraftReference =
  | { readonly status: "resolved"; readonly target: ElementRef }
  | {
      readonly status: "unresolved";
      readonly symbol: string;
      readonly scope?: string;
    };

export interface DraftElement extends Identified {
  readonly kind: "element";
  readonly parent?: DraftReference;
}

export interface DraftRelationshipEnd {
  readonly role: string;
  readonly ref: DraftReference;
}

export interface DraftRelationship extends Identified {
  readonly kind: "relationship";
  readonly ends: readonly DraftRelationshipEnd[];
}

export interface DraftModel {
  readonly kind: "graph";
  readonly id: Id;
  readonly elements: Readonly<Record<Id, DraftElement>>;
  readonly relationships: Readonly<Record<Id, DraftRelationship>>;
}

export interface DraftDocument {
  readonly formatVersion: string;
  readonly documentId: Id;
  readonly models: Readonly<Record<Id, DraftModel>>;
  readonly annotations?: readonly Annotation[];
}

export type CompilationState =
  | {
      readonly status: "valid";
      readonly document: SemanticDocument;
      readonly diagnostics: readonly Diagnostic[];
    }
  | {
      readonly status: "incomplete";
      readonly draft: DraftDocument;
      readonly diagnostics: readonly Diagnostic[];
    }
  | {
      readonly status: "invalid";
      readonly draft: DraftDocument;
      readonly diagnostics: readonly Diagnostic[];
    };

export function isResolvedReference(
  reference: DraftReference,
): reference is { readonly status: "resolved"; readonly target: ElementRef } {
  return reference.status === "resolved";
}

/** Promote a fully-resolved draft to a validated semantic document. */
export function draftToDocument(draft: DraftDocument) {
  const models: Record<Id, GraphModel> = {};

  for (const [modelId, draftModel] of Object.entries(draft.models)) {
    const elements: Record<Id, Element> = {};

    for (const [elementId, draftElement] of Object.entries(
      draftModel.elements,
    )) {
      if (draftElement.parent && !isResolvedReference(draftElement.parent)) {
        return null;
      }

      elements[elementId] = {
        kind: "element",
        id: draftElement.id,
        type: draftElement.type,
        ...(draftElement.name === undefined ? {} : { name: draftElement.name }),
        ...(draftElement.description === undefined
          ? {}
          : { description: draftElement.description }),
        traits: draftElement.traits,
        properties: draftElement.properties,
        ...(draftElement.parent
          ? { parent: (draftElement.parent as { target: ElementRef }).target }
          : {}),
      };
    }

    const relationships: Record<Id, Relationship> = {};

    for (const [relationshipId, draftRelationship] of Object.entries(
      draftModel.relationships,
    )) {
      const ends: RelationshipEnd[] = [];

      for (const end of draftRelationship.ends) {
        if (!isResolvedReference(end.ref)) return null;

        ends.push({ role: end.role, ref: end.ref.target });
      }

      relationships[relationshipId] = {
        kind: "relationship",
        id: draftRelationship.id,
        type: draftRelationship.type,
        ...(draftRelationship.name === undefined
          ? {}
          : { name: draftRelationship.name }),
        traits: draftRelationship.traits,
        properties: draftRelationship.properties,
        ends,
      };
    }

    models[modelId] = {
      kind: "graph",
      id: modelId,
      elements,
      relationships,
    };
  }

  return {
    formatVersion: draft.formatVersion,
    documentId: draft.documentId,
    models,
    ...(draft.annotations ? { annotations: draft.annotations } : {}),
  };
}

export function getGraphModel(
  document: SemanticDocument,
  modelId: Id = DEFAULT_MODEL_ID,
) {
  return document.models[modelId];
}

export function allElements(model: GraphModel) {
  return Object.values(model.elements);
}

export function allRelationships(model: GraphModel) {
  return Object.values(model.relationships);
}

export function emptyDocument(documentId: Id = DEFAULT_DOCUMENT_ID) {
  return {
    formatVersion: FORMAT_VERSION,
    documentId,
    models: {
      [DEFAULT_MODEL_ID]: {
        kind: "graph",
        id: DEFAULT_MODEL_ID,
        elements: {},
        relationships: {},
      },
    },
  } satisfies SemanticDocument;
}
