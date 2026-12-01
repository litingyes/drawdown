import { type SemanticDocument, type Value } from "@drawdown/core";

export interface NewElementInput {
  readonly id?: string;
  readonly type?: string;
  readonly name?: string;
  readonly description?: string;
  readonly traits?: readonly string[];
  readonly properties?: Readonly<Record<string, Value>>;
  readonly parentId?: string | null;
}

export interface ElementPatch {
  readonly type?: string;
  readonly name?: string;
  readonly description?: string | null;
  readonly traits?: readonly string[];
  readonly properties?: Readonly<Record<string, Value>>;
}

export interface NewRelationshipInput {
  readonly id?: string;
  readonly type?: string;
  readonly name?: string;
  readonly traits?: readonly string[];
  readonly properties?: Readonly<Record<string, Value>>;
  readonly ends: readonly {
    readonly role: string;
    readonly elementId: string;
  }[];
}

export interface RelationshipPatch {
  readonly type?: string;
  readonly name?: string | null;
  readonly traits?: readonly string[];
  readonly properties?: Readonly<Record<string, Value>>;
}

export interface NewAnnotationInput {
  readonly id?: string;
  readonly type?: string;
  readonly text?: string;
  readonly motivation?: string;
  readonly targetIds: readonly string[];
}

/**
 * The only mutation surface used by AI agents and the interactive canvas.
 * Text is a projection of the document; coordinates are not part of it.
 */
export type Operation =
  | { readonly op: "addElement"; readonly element: NewElementInput }
  | {
      readonly op: "updateElement";
      readonly id: string;
      readonly patch: ElementPatch;
    }
  | {
      readonly op: "removeElement";
      readonly id: string;
      readonly force?: boolean;
    }
  | {
      readonly op: "moveElement";
      readonly id: string;
      readonly parentId: string | null;
    }
  | {
      readonly op: "addRelationship";
      readonly relationship: NewRelationshipInput;
    }
  | {
      readonly op: "updateRelationship";
      readonly id: string;
      readonly patch: RelationshipPatch;
    }
  | { readonly op: "removeRelationship"; readonly id: string }
  | { readonly op: "annotate"; readonly annotation: NewAnnotationInput }
  | { readonly op: "transaction"; readonly operations: readonly Operation[] };

export interface ApplyOptions {
  readonly baseRevision?: string;
  readonly modelId?: string;
  readonly documentId?: string;
}

export type ApplyStatus = "applied" | "conflict" | "invalid";

export interface ApplyResult {
  readonly status: ApplyStatus;
  readonly document: SemanticDocument;
  readonly revision: string;
  readonly diagnostics: readonly {
    readonly code: string;
    readonly message: string;
  }[];
}
