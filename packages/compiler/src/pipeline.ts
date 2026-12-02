import {
  DEFAULT_DOCUMENT_ID,
  createSourceFile,
  hasErrors,
  type CompilationState,
  type Diagnostic,
  type Id,
  type SourceFile,
} from "@drawdown/core";
import { parse, type CstNode, type DocumentAst } from "@drawdown/language";
import {
  builtinVocabularies,
  createRegistry,
  type CapabilityRegistry,
} from "@drawdown/schema";
import { createEmptyDraft } from "./draft.ts";
import { resolveGraph, type ViewSpec } from "./resolver.ts";
import { type ReferenceLocation, type SourceLocation } from "./source-map.ts";
import { validateDraft } from "./validator.ts";

export interface CompileOptions {
  readonly strict?: boolean;
  readonly documentId?: string;
  readonly registry?: CapabilityRegistry;
}

export interface CompileResult {
  readonly state: CompilationState;
  readonly ast: DocumentAst;
  readonly cst: CstNode;
  readonly source: SourceFile;
  readonly locations: ReadonlyMap<Id, SourceLocation>;
  readonly references: readonly ReferenceLocation[];
  readonly views: readonly ViewSpec[];
  readonly themes: readonly string[];
  readonly imports: readonly string[];
}

export function compile(
  input: SourceFile | string,
  options: CompileOptions = {},
) {
  const source = typeof input === "string" ? createSourceFile(input) : input;
  const strict = options.strict ?? false;
  const documentId = options.documentId ?? DEFAULT_DOCUMENT_ID;
  const registry = options.registry ?? createRegistry(builtinVocabularies());
  const parsed = parse(source);

  if (!parsed.ast.graph) {
    return {
      state: {
        status: "invalid",
        draft: createEmptyDraft(documentId),
        diagnostics: parsed.diagnostics,
      } satisfies CompilationState,
      ast: parsed.ast,
      cst: parsed.cst,
      source,
      locations: new Map<Id, SourceLocation>(),
      references: [],
      views: [],
      themes: [],
      imports: [],
    };
  }

  const resolved = resolveGraph(parsed.ast.graph, {
    strict,
    registry,
    documentId,
    path: source.path,
  });

  const spans = new Map(
    resolved.entries.map((entry) => [entry.id, entry.span] as const),
  );

  const validated = validateDraft(resolved.draft, {
    strict,
    registry,
    path: source.path,
    spans,
  });

  const diagnostics: Diagnostic[] = [
    ...parsed.diagnostics,
    ...resolved.diagnostics,
    ...validated.diagnostics,
  ];

  let state: CompilationState;

  if (hasErrors(diagnostics)) {
    state = { status: "invalid", draft: resolved.draft, diagnostics };
  } else if (validated.document) {
    state = { status: "valid", document: validated.document, diagnostics };
  } else {
    state = { status: "incomplete", draft: resolved.draft, diagnostics };
  }

  return {
    state,
    ast: parsed.ast,
    cst: parsed.cst,
    source,
    locations: resolved.locations,
    references: resolved.references,
    views: resolved.views,
    themes: resolved.themes,
    imports: resolved.imports,
  };
}

export function compileText(
  text: string,
  options: CompileOptions & { path?: string } = {},
) {
  return compile(createSourceFile(text, options.path), options);
}
