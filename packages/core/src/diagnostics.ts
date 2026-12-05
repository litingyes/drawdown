import { type SourceFile, type SourceSpan, locationOf } from "./source.ts";

export type Severity = "error" | "warning" | "info";

/**
 * Stable diagnostic codes. These are part of the public compiler surface:
 * editors, agents and tests match on codes, never on message text.
 */
export const DIAGNOSTIC_CODES = {
  syntax: "E_SYNTAX",
  unexpectedToken: "E_UNEXPECTED_TOKEN",
  unterminatedString: "E_UNTERMINATED_STRING",
  unclosedBlock: "E_UNCLOSED_BLOCK",
  duplicateSymbol: "E_DUPLICATE_SYMBOL",
  duplicateId: "E_DUPLICATE_ID",
  unresolvedReference: "E_UNRESOLVED_REFERENCE",
  containmentCycle: "E_CONTAINMENT_CYCLE",
  reservedWord: "E_RESERVED_WORD",
  chainLabel: "E_CHAIN_LABEL",
  invalidOperation: "E_INVALID_OPERATION",
  invalidRelationship: "E_INVALID_RELATIONSHIP",
  duplicateView: "E_DUPLICATE_VIEW",
  duplicateTheme: "E_DUPLICATE_THEME",
  revisionConflict: "E_REVISION_CONFLICT",
  elementInUse: "E_ELEMENT_IN_USE",
  patchUnsupported: "E_PATCH_UNSUPPORTED",
  patchUnverified: "E_PATCH_UNVERIFIED",
  unresolvedDraft: "W_UNRESOLVED_REFERENCE",
  unknownType: "W_UNKNOWN_TYPE",
  unknownTrait: "W_UNKNOWN_TRAIT",
  propertyInvalid: "W_PROPERTY_INVALID",
  propertyRequired: "W_PROPERTY_REQUIRED",
  propertyUnknown: "W_PROPERTY_UNKNOWN",
  implicitNode: "W_IMPLICIT_NODE",
  selfEdge: "W_SELF_EDGE",
  importUnsupported: "W_IMPORT_UNSUPPORTED",
  extensionInvalid: "E_EXTENSION_INVALID",
  extensionConflict: "E_EXTENSION_CONFLICT",
  extensionIncompatible: "W_EXTENSION_INCOMPATIBLE",
  extensionUnsupported: "W_EXTENSION_UNSUPPORTED",
  themeInvalid: "W_THEME_INVALID",
  unsupportedViewOption: "W_UNSUPPORTED_VIEW_OPTION",
  viewInvalid: "W_VIEW_INVALID",
  notConnectable: "W_NOT_CONNECTABLE",
  unknownLayoutOption: "W_UNKNOWN_LAYOUT_OPTION",
  iconUnknown: "W_ICON_UNKNOWN",
  iconSimplified: "W_ICON_SIMPLIFIED",
  iconInvalid: "W_ICON_INVALID",
  imageInvalid: "W_IMAGE_INVALID",
} as const;

export type DiagnosticCode =
  (typeof DIAGNOSTIC_CODES)[keyof typeof DIAGNOSTIC_CODES];

export interface RelatedInformation {
  readonly message: string;
  readonly span?: SourceSpan;
  readonly path?: string;
}

export interface Diagnostic {
  readonly code: DiagnosticCode;
  readonly severity: Severity;
  readonly message: string;
  readonly span?: SourceSpan;
  readonly path?: string;
  readonly related?: readonly RelatedInformation[];
}

export interface DiagnosticInput {
  readonly code: DiagnosticCode;
  readonly message: string;
  readonly span?: SourceSpan;
  readonly path?: string;
  readonly related?: readonly RelatedInformation[];
}

export function error(input: DiagnosticInput) {
  return { ...input, severity: "error" } satisfies Diagnostic;
}

export function warning(input: DiagnosticInput) {
  return { ...input, severity: "warning" } satisfies Diagnostic;
}

export function info(input: DiagnosticInput) {
  return { ...input, severity: "info" } satisfies Diagnostic;
}

export function hasErrors(diagnostics: readonly Diagnostic[]) {
  return diagnostics.some((diagnostic) => diagnostic.severity === "error");
}

export function countBySeverity(diagnostics: readonly Diagnostic[]) {
  const counts: Record<Severity, number> = { error: 0, warning: 0, info: 0 };

  for (const diagnostic of diagnostics) counts[diagnostic.severity] += 1;

  return counts;
}

/**
 * Human-readable one-line diagnostic:
 * `path:line:column  error[E_CODE]  message`
 */
export function formatDiagnostic(diagnostic: Diagnostic, file?: SourceFile) {
  const location =
    file && diagnostic.span
      ? locationOf(file, diagnostic.span)
      : diagnostic.path;

  const where = location ? `${location}  ` : "";

  return `${where}${diagnostic.severity}[${diagnostic.code}]  ${diagnostic.message}`;
}

export function formatDiagnostics(
  diagnostics: readonly Diagnostic[],
  file?: SourceFile,
) {
  return diagnostics
    .map((diagnostic) => formatDiagnostic(diagnostic, file))
    .join("\n");
}
