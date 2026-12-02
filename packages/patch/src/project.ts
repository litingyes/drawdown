import {
  DEFAULT_DOCUMENT_ID,
  DEFAULT_MODEL_ID,
  DIAGNOSTIC_CODES,
  createSourceFile,
  emptyDocument,
  error,
  type Diagnostic,
  type SemanticDocument,
  type SourceFile,
  type SourceSpan,
} from "@drawdown/core";
import { compile, type CompileOptions } from "@drawdown/compiler";
import {
  applyOperations,
  computeRevision,
  type Operation,
} from "@drawdown/operations";
import { type CapabilityRegistry } from "@drawdown/schema";
import {
  alignAnnotations,
  collectAddedAnnotations,
  missingAnnotations,
} from "./annotations.ts";
import { buildEdits } from "./edit/build.ts";
import { buildSyntaxIndex } from "./cst.ts";
import { diffDocuments, movedElements } from "./diff.ts";
import { applyTextEdits, lineEndingOf, type TextEdit } from "./edits.ts";
import { PatchVerificationFailure, UnsupportedPatch } from "./errors.ts";
import { normalizeDocument } from "./normalize.ts";
import { planElements, type Plan } from "./plan.ts";
import { validateAnnotations, validateDiff } from "./validate.ts";

export type TextProjectionStatus =
  | "applied"
  | "conflict"
  | "invalid"
  | "unsupported"
  | "unverified";

export interface TextProjectionOptions {
  readonly baseRevision?: string;
  readonly strict?: boolean;
  readonly path?: string;
  readonly documentId?: string;
  readonly modelId?: string;
  readonly registry?: CapabilityRegistry;
}

export interface TextProjectionResult {
  readonly status: TextProjectionStatus;
  readonly text: string;
  readonly edits: readonly TextEdit[];
  readonly document: SemanticDocument;
  readonly revision: string;
  readonly diagnostics: readonly Diagnostic[];
}

/**
 * Apply semantic operations and project the result back to `.draw` text.
 *
 * This is the text-projection entry point for agents and editors: it never
 * patches the text directly, it patches the model and then writes only the
 * statements that changed. The result is verified by recompiling the text.
 */
export function applyOperationsToText(
  input: SourceFile | string,
  operations: readonly Operation[],
  options: TextProjectionOptions = {},
) {
  const source =
    typeof input === "string"
      ? createSourceFile(input, options.path ?? "<input>")
      : input;

  const text = source.text;

  const compileOptions: CompileOptions = {
    ...(options.strict === undefined ? {} : { strict: options.strict }),
    ...(options.documentId === undefined
      ? {}
      : { documentId: options.documentId }),
    ...(options.registry === undefined ? {} : { registry: options.registry }),
  };

  const compiled = compile(source, compileOptions);

  if (compiled.state.status !== "valid") {
    const document = emptyDocument(options.documentId ?? DEFAULT_DOCUMENT_ID);

    return makeResult(
      "invalid",
      text,
      document,
      computeRevision(document),
      compiled.state.diagnostics,
    );
  }

  const beforeDocument = compiled.state.document;
  const beforeRevision = computeRevision(beforeDocument);
  const modelId = options.modelId ?? DEFAULT_MODEL_ID;

  try {
    const applied = applyOperations(beforeDocument, operations, {
      ...(options.baseRevision === undefined
        ? {}
        : { baseRevision: options.baseRevision }),
      ...(options.modelId === undefined ? {} : { modelId: options.modelId }),
      ...(options.documentId === undefined
        ? {}
        : { documentId: options.documentId }),
    });

    if (applied.status === "conflict") {
      return makeResult("conflict", text, beforeDocument, beforeRevision, [
        error({
          code: DIAGNOSTIC_CODES.revisionConflict,
          message:
            applied.diagnostics[0]?.message ?? "document revision conflict",
          path: source.path,
        }),
      ]);
    }

    if (applied.status === "invalid") {
      return makeResult(
        "invalid",
        text,
        beforeDocument,
        beforeRevision,
        applied.diagnostics.map((diagnostic) =>
          applyDiagnostic(diagnostic, source.path),
        ),
      );
    }

    const after = applied.document;
    const afterModel = after.models[modelId];

    if (!afterModel) {
      throw new UnsupportedPatch(`model \`${modelId}\` does not exist`);
    }

    const rawDiff = diffDocuments(beforeDocument, after, modelId);

    const plan: Plan = planElements(
      rawDiff.addedElements,
      movedElements(rawDiff),
      after,
      compiled,
      modelId,
    );

    const normalized = normalizeDocument(after, compiled, plan, modelId);
    const diff = diffDocuments(beforeDocument, normalized, modelId);
    const annotations = collectAddedAnnotations(beforeDocument, normalized);

    validateDiff(diff, normalized, plan, modelId, compiled);

    validateAnnotations(
      annotations.all,
      missingAnnotations(beforeDocument, normalized),
      normalized,
      modelId,
      compiled,
    );

    const syntax = buildSyntaxIndex(compiled.ast, compiled.cst);

    const edits = buildEdits(diff, {
      after: normalized,
      compiled,
      plan,
      syntax,
      modelId,
      eol: lineEndingOf(text),
      moved: movedElements(diff),
      addedAnnotations: annotations.byTarget,
    });

    const patchedText = applyTextEdits(text, edits);

    const recompiled = compile(
      createSourceFile(patchedText, source.path),
      compileOptions,
    );

    if (recompiled.state.status !== "valid") {
      return makeResult("invalid", text, beforeDocument, beforeRevision, [
        patchDiagnostic(
          DIAGNOSTIC_CODES.patchUnverified,
          "the projected text does not compile",
          source.path,
        ),
        ...recompiled.state.diagnostics,
      ]);
    }

    const aligned = alignAnnotations(normalized, recompiled.state.document);

    if (aligned === undefined) {
      return makeResult("unverified", text, beforeDocument, beforeRevision, [
        patchDiagnostic(
          DIAGNOSTIC_CODES.patchUnverified,
          "the projected text does not reproduce the annotations",
          source.path,
        ),
      ]);
    }

    const targetRevision = computeRevision(aligned);
    const actualRevision = computeRevision(recompiled.state.document);

    if (targetRevision !== actualRevision) {
      return makeResult("unverified", text, beforeDocument, beforeRevision, [
        patchDiagnostic(
          DIAGNOSTIC_CODES.patchUnverified,
          `projected revision ${actualRevision} does not match target ${targetRevision}`,
          source.path,
        ),
      ]);
    }

    return makeResult(
      "applied",
      patchedText,
      recompiled.state.document,
      actualRevision,
      recompiled.state.diagnostics,
      edits,
    );
  } catch (failure) {
    if (failure instanceof UnsupportedPatch) {
      return makeResult("unsupported", text, beforeDocument, beforeRevision, [
        patchDiagnostic(
          DIAGNOSTIC_CODES.patchUnsupported,
          failure.message,
          source.path,
          failure.span,
        ),
      ]);
    }

    if (failure instanceof PatchVerificationFailure) {
      return makeResult("unverified", text, beforeDocument, beforeRevision, [
        patchDiagnostic(
          DIAGNOSTIC_CODES.patchUnverified,
          failure.message,
          source.path,
        ),
      ]);
    }

    if (failure instanceof Error) {
      return makeResult("unverified", text, beforeDocument, beforeRevision, [
        patchDiagnostic(
          DIAGNOSTIC_CODES.patchUnverified,
          `text projection failed: ${failure.message}`,
          source.path,
        ),
      ]);
    }

    throw failure;
  }
}

function applyDiagnostic(
  diagnostic: { readonly code: string; readonly message: string },
  path: string,
) {
  const code =
    Object.values(DIAGNOSTIC_CODES).find(
      (candidate) => candidate === diagnostic.code,
    ) ?? DIAGNOSTIC_CODES.invalidOperation;

  return error({ code, message: diagnostic.message, path });
}

function patchDiagnostic(
  code: Diagnostic["code"],
  message: string,
  path: string,
  span?: SourceSpan,
) {
  return error({
    code,
    message,
    path,
    ...(span === undefined ? {} : { span }),
  });
}

function makeResult(
  status: TextProjectionStatus,
  text: string,
  document: SemanticDocument,
  revision: string,
  diagnostics: readonly Diagnostic[],
  edits: readonly TextEdit[] = [],
) {
  return {
    status,
    text,
    edits,
    document,
    revision,
    diagnostics,
  } satisfies TextProjectionResult;
}
