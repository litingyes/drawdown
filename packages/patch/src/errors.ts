import { type SourceSpan } from "@drawdown/core";

/** The operations are valid, but their result cannot be written as text yet. */
export class UnsupportedPatch extends Error {
  readonly span?: SourceSpan;

  constructor(message: string, span?: SourceSpan) {
    super(message);

    this.name = "UnsupportedPatch";
    this.span = span;
  }
}

/** The projection produced text that does not reproduce the target document. */
export class PatchVerificationFailure extends Error {
  constructor(message: string) {
    super(message);

    this.name = "PatchVerificationFailure";
  }
}
