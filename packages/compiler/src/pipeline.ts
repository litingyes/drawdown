import {
  DEFAULT_DOCUMENT_ID,
  createSourceFile,
  hasErrors,
  type CompilationState,
  type Diagnostic,
  type DraftDocument,
  type Id,
  type SourceFile,
  type SourceSpan,
} from "@drawdown/core";
import {
  parse,
  type CstNode,
  type DocumentAst,
  type ParseResult,
  type Statement,
} from "@drawdown/language";
import {
  builtinVocabularies,
  createRegistry,
  type CapabilityRegistry,
} from "@drawdown/schema";
import { type ThemeSpec } from "@drawdown/theme";
import { createEmptyDraft } from "./draft.ts";
import { type ResolutionGraph, type SiteRecord } from "./graph/types.ts";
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
  readonly themes: readonly ThemeSpec[];
  readonly imports: readonly string[];
}

export interface CompileDetails extends CompileResult {
  readonly draft: DraftDocument;
  readonly spanById: ReadonlyMap<Id, SourceSpan>;
  readonly resolvedDiagnostics: readonly Diagnostic[];
  readonly validatedDiagnostics: readonly Diagnostic[];
  readonly graph?: ResolutionGraph;
}

export function compileParsed(
  source: SourceFile,
  parsed: ParseResult,
  options: CompileOptions = {},
  context: {
    readonly reuse?: WeakMap<Statement, SiteRecord>;
    readonly track?: boolean;
  } = {},
) {
  const strict = options.strict ?? false;
  const documentId = options.documentId ?? DEFAULT_DOCUMENT_ID;
  const registry = options.registry ?? createRegistry(builtinVocabularies());

  if (!parsed.ast.graph) {
    const draft = createEmptyDraft(documentId);

    return {
      state: {
        status: "invalid",
        draft,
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
      draft,
      spanById: new Map<Id, SourceSpan>(),
      resolvedDiagnostics: [],
      validatedDiagnostics: [],
    };
  }

  const resolved = resolveGraph(
    parsed.ast.graph,
    {
      strict,
      registry,
      documentId,
      path: source.path,
    },
    context,
  );

  const spanById = new Map(
    resolved.entries.map((entry) => [entry.id, entry.span] as const),
  );

  for (const [id, location] of resolved.locations) {
    if (spanById.has(id)) continue;

    spanById.set(id, location.statementSpan ?? location.span);
  }

  const validated = validateDraft(resolved.draft, {
    strict,
    registry,
    path: source.path,
    spans: spanById,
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
    draft: resolved.draft,
    spanById,
    resolvedDiagnostics: resolved.diagnostics,
    validatedDiagnostics: validated.diagnostics,
    ...(resolved.graph === undefined ? {} : { graph: resolved.graph }),
  };
}

export function compile(
  input: SourceFile | string,
  options: CompileOptions = {},
) {
  const source = typeof input === "string" ? createSourceFile(input) : input;

  return toCompileResult(compileParsed(source, parse(source), options));
}

export function compileText(
  text: string,
  options: CompileOptions & { path?: string } = {},
) {
  return compile(createSourceFile(text, options.path), options);
}

function toCompileResult(details: CompileDetails) {
  return {
    state: details.state,
    ast: details.ast,
    cst: details.cst,
    source: details.source,
    locations: details.locations,
    references: details.references,
    views: details.views,
    themes: details.themes,
    imports: details.imports,
  };
}
