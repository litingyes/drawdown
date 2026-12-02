import { type SemanticDocument } from "@drawdown/core";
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
}
