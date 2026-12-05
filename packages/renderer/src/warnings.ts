import { type DiagnosticCode } from "@drawdown/core";

/** A non-fatal problem met while building the Scene. */
export interface SceneWarning {
  readonly code: DiagnosticCode;
  readonly message: string;
  readonly elementId?: string;
  readonly reference?: string;
}
