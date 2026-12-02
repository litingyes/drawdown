import {
  type Annotation,
  type Element,
  type Id,
  type SemanticDocument,
} from "@drawdown/core";
import { type CompileResult } from "@drawdown/compiler";
import { type SyntaxIndex } from "../cst.ts";
import { type Plan } from "../plan.ts";

export interface EditContext {
  readonly after: SemanticDocument;
  readonly compiled: CompileResult;
  readonly plan: Plan;
  readonly syntax: SyntaxIndex;
  readonly modelId: string;
  readonly eol: string;
  /** Elements whose declaration moves to another container. */
  readonly moved: readonly Element[];
  /** Annotations added by the operation batch, grouped by their only target. */
  readonly addedAnnotations: ReadonlyMap<Id, readonly Annotation[]>;
}
