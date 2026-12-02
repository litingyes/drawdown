import {
  DEFAULT_DOCUMENT_ID,
  hasErrors,
  type CompilationState,
  type Diagnostic,
  type DraftDocument,
  type SourceFile,
} from "@drawdown/core";
import {
  IncrementalParser,
  type IncrementalParseStats,
  type ParseResult,
  type TextChange,
} from "@drawdown/language";
import {
  builtinVocabularies,
  createRegistry,
  type CapabilityRegistry,
} from "@drawdown/schema";
import {
  compileParsed,
  type CompileDetails,
  type CompileOptions,
  type CompileResult,
} from "../pipeline.ts";
import { planAssembly } from "./plan.ts";
import { createSemanticGraph, type SemanticGraph } from "../graph/query.ts";
import { sessionMapping } from "./mapping.ts";
import { patchSession } from "./patch.ts";
import {
  sessionSyntax,
  type SessionSnapshot,
  type UnitSnapshot,
} from "./syntax.ts";

export type CompileMode = "cached" | "patched" | "assembled" | "full";

export interface CompileSessionStats {
  readonly mode: CompileMode;
  readonly reusedStatements: number;
  readonly patchedStatements: number;
  readonly assembledStatements: number;
  readonly syntax: IncrementalParseStats;
}

export interface CompileSessionOptions extends CompileOptions {
  readonly path?: string;
}

export interface CompileSessionUpdate extends CompileResult {
  readonly stats: CompileSessionStats;
}

/**
 * A long-lived compiler session for editors and language services.
 *
 * It re-parses only the edited statement window, reuses the previous semantic
 * result when nothing semantic changed, patches stable declarations in place
 * when the document topology is unchanged, and falls back to a full resolve
 * otherwise. Every path returns the same result as a full compile.
 */
export class CompilerSession {
  private readonly parser: IncrementalParser;
  private readonly compileOptions: CompileOptions;
  private readonly strict: boolean;
  private readonly registry: CapabilityRegistry;
  private snapshot: SessionSnapshot;
  private current: CompileResult;
  private graphIndex: SemanticGraph | undefined;

  constructor(text: string, options: CompileSessionOptions = {}) {
    const strict = options.strict ?? false;
    const registry = options.registry ?? createRegistry(builtinVocabularies());

    this.compileOptions = {
      strict,
      documentId: options.documentId ?? DEFAULT_DOCUMENT_ID,
      registry,
    };

    this.strict = strict;
    this.registry = registry;
    this.parser = new IncrementalParser(text, options.path);

    this.snapshot = createSnapshot(
      this.parser.result,
      this.parser.source,
      compileParsed(
        this.parser.source,
        this.parser.result,
        this.compileOptions,
        { track: true },
      ),
    );

    this.current = toResult(this.snapshot);
  }

  get text() {
    return this.parser.text;
  }

  get result() {
    return this.current;
  }

  get graph() {
    this.graphIndex ??= createSemanticGraph(
      this.snapshot.draft,
      this.snapshot.locations,
    );

    return this.graphIndex;
  }

  update(change: TextChange) {
    const parsedUpdate = this.parser.update(change);
    const parsed = this.parser.result;
    const source = this.parser.source;

    const units = sessionSyntax.buildUnits(
      parsed.ast,
      this.snapshot.units,
      change,
    );

    const topology = sessionSyntax.topologyOf(units);
    const cached = this.tryCached(parsed, source, change, units, topology);

    if (cached !== null) {
      this.snapshot = cached;
      this.current = toResult(cached);
      this.graphIndex = undefined;

      return {
        ...this.current,
        stats: {
          mode: "cached",
          reusedStatements: units.size,
          patchedStatements: 0,
          assembledStatements: 0,
          syntax: parsedUpdate.stats,
        },
      } satisfies CompileSessionUpdate;
    }

    const changed = sessionSyntax.changedPaths(this.snapshot.units, units);

    const patched = patchSession(
      this.snapshot,
      units,
      topology,
      parsed,
      source,
      change,
      { strict: this.strict, registry: this.registry },
    );

    if (patched !== null) {
      this.snapshot = patched;
      this.current = toResult(patched);
      this.graphIndex = undefined;

      return {
        ...this.current,
        stats: {
          mode: "patched",
          reusedStatements: units.size - changed.length,
          patchedStatements: changed.length,
          assembledStatements: 0,
          syntax: parsedUpdate.stats,
        },
      } satisfies CompileSessionUpdate;
    }

    const plan = planAssembly(this.snapshot, units, parsed);

    if (plan !== null) {
      const details = compileParsed(source, parsed, this.compileOptions, {
        reuse: plan.reuse,
        track: true,
      });

      if (details.resolvedDiagnostics.length === 0) {
        const snapshot = createSnapshot(parsed, source, details, units);

        this.snapshot = snapshot;
        this.current = toResult(snapshot);
        this.graphIndex = undefined;

        return {
          ...this.current,
          stats: {
            mode: "assembled",
            reusedStatements: units.size - plan.assembledUnits.size,
            patchedStatements: 0,
            assembledStatements: plan.assembledUnits.size,
            syntax: parsedUpdate.stats,
          },
        } satisfies CompileSessionUpdate;
      }
    }

    this.snapshot = createSnapshot(
      parsed,
      source,
      compileParsed(source, parsed, this.compileOptions, { track: true }),
      units,
    );

    this.current = toResult(this.snapshot);
    this.graphIndex = undefined;

    return {
      ...this.current,
      stats: {
        mode: "full",
        reusedStatements: 0,
        patchedStatements: 0,
        assembledStatements: 0,
        syntax: parsedUpdate.stats,
      },
    } satisfies CompileSessionUpdate;
  }

  setText(text: string) {
    if (text === this.text) {
      return {
        ...this.current,
        stats: {
          mode: "cached",
          reusedStatements: this.snapshot.units.size,
          patchedStatements: 0,
          assembledStatements: 0,
          syntax: {
            mode: "incremental",
            reusedStatements: this.snapshot.units.size,
            reparsedStatements: 0,
          },
        },
      } satisfies CompileSessionUpdate;
    }

    const change = minimalChange(this.text, text);

    return this.update(change);
  }

  private tryCached(
    parsed: ParseResult,
    source: SourceFile,
    change: TextChange,
    units: ReadonlyMap<string, UnitSnapshot>,
    topology: string,
  ) {
    if (
      this.snapshot.parseDiagnostics.length > 0 ||
      parsed.diagnostics.length > 0
    ) {
      return null;
    }

    if (!sessionSyntax.sameSemanticUnits(this.snapshot.units, units)) {
      return null;
    }

    if (this.snapshot.topology !== topology) return null;

    if (
      sessionSyntax.diagnosticsKey(this.snapshot.parseDiagnostics) !==
      sessionSyntax.diagnosticsKey(parsed.diagnostics)
    ) {
      return null;
    }

    if (!sessionMapping.canRemapSpans(this.snapshot, change, true, true)) {
      return null;
    }

    const resolvedDiagnostics = this.snapshot.resolvedDiagnostics.map(
      (diagnostic) => sessionMapping.mapDiagnostic(diagnostic, change),
    );

    const validatedDiagnostics = this.snapshot.validatedDiagnostics.map(
      (diagnostic) => sessionMapping.mapDiagnostic(diagnostic, change),
    );

    const diagnostics = [
      ...parsed.diagnostics,
      ...resolvedDiagnostics,
      ...validatedDiagnostics,
    ];

    const state = cachedState(
      this.snapshot.state,
      this.snapshot.draft,
      diagnostics,
    );

    return {
      parsed,
      source,
      state,
      draft: this.snapshot.draft,
      spanById: sessionMapping.mapSpanById(this.snapshot.spanById, change),
      locations: sessionMapping.mapLocations(this.snapshot.locations, change),
      references: sessionMapping.mapReferences(
        this.snapshot.references,
        change,
      ),
      views: this.snapshot.views,
      themes: this.snapshot.themes,
      imports: this.snapshot.imports,
      parseDiagnostics: parsed.diagnostics,
      resolvedDiagnostics,
      validatedDiagnostics,
      units,
      topology,
      ids: this.snapshot.ids,
      sites: this.snapshot.sites,
    } satisfies SessionSnapshot;
  }
}

function createSnapshot(
  parsed: ParseResult,
  source: SourceFile,
  details: CompileDetails,
  units: ReadonlyMap<string, UnitSnapshot> = sessionSyntax.buildUnits(
    parsed.ast,
  ),
) {
  return {
    parsed,
    source,
    state: details.state,
    draft: details.draft,
    spanById: details.spanById,
    locations: details.locations,
    references: details.references,
    views: details.views,
    themes: details.themes,
    imports: details.imports,
    parseDiagnostics: parsed.diagnostics,
    resolvedDiagnostics: details.resolvedDiagnostics,
    validatedDiagnostics: details.validatedDiagnostics,
    units,
    topology: sessionSyntax.topologyOf(units),
    ids: sessionSyntax.buildIdMaps(units, details.locations),
    sites: sessionSyntax.sitesByUnit(details.graph, units),
  } satisfies SessionSnapshot;
}

function toResult(snapshot: SessionSnapshot) {
  return {
    state: snapshot.state,
    ast: snapshot.parsed.ast,
    cst: snapshot.parsed.cst,
    source: snapshot.source,
    locations: snapshot.locations,
    references: snapshot.references,
    views: snapshot.views,
    themes: snapshot.themes,
    imports: snapshot.imports,
  } satisfies CompileResult;
}

function cachedState(
  previous: CompilationState,
  draft: DraftDocument,
  diagnostics: readonly Diagnostic[],
) {
  if (hasErrors(diagnostics)) {
    return { status: "invalid", draft, diagnostics } satisfies CompilationState;
  }

  if (previous.status === "valid") {
    return {
      status: "valid",
      document: previous.document,
      diagnostics,
    } satisfies CompilationState;
  }

  if (previous.status === "incomplete") {
    return {
      status: "incomplete",
      draft,
      diagnostics,
    } satisfies CompilationState;
  }

  return { status: "invalid", draft, diagnostics } satisfies CompilationState;
}

function minimalChange(previous: string, next: string) {
  let start = 0;

  while (start < previous.length && start < next.length) {
    if (previous[start] !== next[start]) break;

    start += 1;
  }

  let previousEnd = previous.length;
  let nextEnd = next.length;

  while (previousEnd > start && nextEnd > start) {
    if (previous[previousEnd - 1] !== next[nextEnd - 1]) break;

    previousEnd -= 1;

    nextEnd -= 1;
  }

  return {
    start,
    end: previousEnd,
    newText: next.slice(start, nextEnd),
  };
}
