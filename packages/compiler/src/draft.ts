import {
  DEFAULT_DOCUMENT_ID,
  DEFAULT_MODEL_ID,
  FORMAT_VERSION,
  type Annotation,
  type DraftDocument,
  type DraftElement,
  type DraftModel,
  type DraftReference,
  type DraftRelationship,
  type ElementRef,
  type Id,
  type Value,
} from "@drawdown/core";

export function resolvedReference(target: ElementRef) {
  return { status: "resolved", target } satisfies DraftReference;
}

export function unresolvedReference(symbol: string, scope?: string) {
  return {
    status: "unresolved",
    symbol,
    ...(scope === undefined || scope.length === 0 ? {} : { scope }),
  } satisfies DraftReference;
}

export function createEmptyDraft(documentId: string = DEFAULT_DOCUMENT_ID) {
  const draft: DraftDocument = {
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
  };

  return draft;
}

export function createDraftModel(
  elements: Readonly<Record<Id, DraftElement>>,
  relationships: Readonly<Record<Id, DraftRelationship>>,
) {
  return {
    kind: "graph",
    id: DEFAULT_MODEL_ID,
    elements,
    relationships,
  } satisfies DraftModel;
}

export function createDraftDocument(
  documentId: string,
  elements: Readonly<Record<Id, DraftElement>>,
  relationships: Readonly<Record<Id, DraftRelationship>>,
  annotations: readonly Annotation[],
) {
  return {
    formatVersion: FORMAT_VERSION,
    documentId,
    models: { [DEFAULT_MODEL_ID]: createDraftModel(elements, relationships) },
    ...(annotations.length === 0 ? {} : { annotations }),
  } satisfies DraftDocument;
}

/** Extract the reserved `id` property; it is identity, not data. */
export function extractExplicitId(properties: Readonly<Record<string, Value>>) {
  if (!("id" in properties)) return { rest: { ...properties } };

  const raw = properties["id"];
  const rest: Record<string, Value> = { ...properties };

  delete rest["id"];

  if (typeof raw === "string" && raw.length > 0) return { id: raw, rest };

  return { rest, invalid: raw };
}
