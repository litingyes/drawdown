import { compileText, type SourceLocation } from "@drawdown/compiler";
import {
  createSourceFile,
  positionAt,
  type Diagnostic,
  type DraftDocument,
  type SemanticDocument,
  type SourceFile,
} from "@drawdown/core";
import { createIconRegistry } from "@drawdown/icons";
import { formatDocument, parse } from "@drawdown/language";
import { type LayoutResult } from "@drawdown/layout";
import {
  PipelineSession,
  present,
  type PipelineSessionOptions,
} from "@drawdown/pipeline";
import { renderSvg, type SceneGraph } from "@drawdown/renderer";
import { drawdownIconPack } from "@drawdown/plugin-icons";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import { type ViewProjection } from "@drawdown/view";
import {
  type Direction,
  type RenderedDiagnostic,
  type SourceLocationView,
} from "./types.ts";

const registry = createRegistry(builtinVocabularies());

const icons = createIconRegistry([drawdownIconPack]);

export interface RenderOptions {
  readonly direction?: Direction;
  readonly strict?: boolean;
  readonly theme?: string;
  readonly title?: string;
  readonly view?: string;
  readonly include?: {
    readonly document?: boolean;
    readonly draft?: boolean;
    readonly locations?: boolean;
  };
}

export interface RenderResult {
  readonly status: "valid" | "invalid" | "incomplete";
  readonly diagnostics: readonly RenderedDiagnostic[];
  readonly svg?: string;
  readonly width?: number;
  readonly height?: number;
  readonly document?: SemanticDocument;
  readonly draft?: DraftDocument;
  readonly locations?: readonly SourceLocationView[];
  readonly view?: ViewProjection;
  readonly layout?: LayoutResult;
  readonly scene?: SceneGraph;
  readonly viewError?: string;
  readonly themeError?: string;
}

export function renderSource(source: string, options: RenderOptions = {}) {
  const compiled = compileText(source, {
    path: "example.draw",
    registry,
    strict: options.strict ?? false,
  });

  const diagnostics = toDiagnostics(
    compiled.state.diagnostics,
    compiled.source,
  );

  const status = compiled.state.status;

  const document =
    options.include?.document && compiled.state.status === "valid"
      ? compiled.state.document
      : undefined;

  const draft =
    options.include?.draft && compiled.state.status !== "valid"
      ? compiled.state.draft
      : undefined;

  const locations = options.include?.locations
    ? toLocations(compiled.locations, compiled.source)
    : undefined;

  const presented = present(compiled, {
    direction: options.direction,
    registry,
    ...(options.theme === undefined ? {} : { theme: options.theme }),
    ...(options.title === undefined ? {} : { title: options.title }),
    ...(options.view === undefined ? {} : { view: options.view }),
    icons,
  });

  if (presented.status === "unknown-view") {
    const result: RenderResult = {
      diagnostics,
      ...(document === undefined ? {} : { document }),
      ...(draft === undefined ? {} : { draft }),
      ...(locations === undefined ? {} : { locations }),
      status,
      viewError: presented.selector,
    };

    return result;
  }

  if (presented.status === "unknown-theme") {
    const result: RenderResult = {
      diagnostics,
      ...(document === undefined ? {} : { document }),
      ...(draft === undefined ? {} : { draft }),
      ...(locations === undefined ? {} : { locations }),
      status,
      themeError: presented.selector,
    };

    return result;
  }

  if (presented.status !== "rendered") {
    const result: RenderResult = {
      diagnostics,
      ...(document === undefined ? {} : { document }),
      ...(draft === undefined ? {} : { draft }),
      ...(locations === undefined ? {} : { locations }),
      status,
    };

    return result;
  }

  const scene = presented.scene;

  const result: RenderResult = {
    diagnostics: toDiagnostics(
      [...compiled.state.diagnostics, ...presented.warnings],
      compiled.source,
    ),
    document,
    draft,
    height: scene.height,
    layout: presented.layout,
    locations,
    scene,
    status,
    svg: renderSvg(scene),
    view: presented.view,
    width: scene.width,
  };

  return result;
}

export function createSession(
  text: string,
  options: {
    readonly direction?: Direction;
    readonly stability?: "cold" | "stable";
    readonly strict?: boolean;
    readonly theme?: string;
    readonly view?: string;
  } = {},
) {
  const sessionOptions: PipelineSessionOptions = {
    path: "playground.draw",
    registry,
    icons,
    ...(options.theme === undefined ? {} : { theme: options.theme }),
    ...(options.direction === undefined
      ? {}
      : { direction: options.direction }),
    ...(options.strict === undefined ? {} : { strict: options.strict }),
    ...(options.stability === undefined
      ? {}
      : { stability: options.stability }),
    ...(options.view === undefined ? {} : { view: options.view }),
  };

  return new PipelineSession(text, sessionOptions);
}

export function formatSource(text: string) {
  const source = createSourceFile(text, "format.draw");
  const parsed = parse(source);

  const errors = parsed.diagnostics.filter(
    (diagnostic) => diagnostic.severity === "error",
  );

  if (errors.length > 0) {
    return {
      diagnostics: toDiagnostics(parsed.diagnostics, source),
      ok: false as const,
      text,
    };
  }

  return {
    diagnostics: toDiagnostics(parsed.diagnostics, source),
    ok: true as const,
    text: formatDocument(parsed.ast),
  };
}

export function sceneToSvg(scene: SceneGraph) {
  return renderSvg(scene);
}

export function renderedDiagnostics(
  diagnostics: readonly Diagnostic[],
  source: SourceFile,
) {
  return toDiagnostics(diagnostics, source);
}

export function registryManifest() {
  return registry.manifest();
}

function toDiagnostics(diagnostics: readonly Diagnostic[], source: SourceFile) {
  return diagnostics.map((diagnostic) => {
    const position =
      diagnostic.span === undefined
        ? undefined
        : positionAt(source, diagnostic.span.start);

    return {
      code: diagnostic.code,
      message: diagnostic.message,
      severity: diagnostic.severity,
      ...(position === undefined
        ? {}
        : {
            column: position.column,
            line: position.line,
            offset: position.offset,
          }),
      ...(diagnostic.path === undefined ? {} : { path: diagnostic.path }),
    };
  });
}

function toLocations(
  locations: ReadonlyMap<string, SourceLocation>,
  source: SourceFile,
) {
  return [...locations.values()]
    .map((location) => {
      const position = positionAt(
        source,
        (location.statementSpan ?? location.span).start,
      );

      return {
        alias: location.alias,
        column: position.column,
        declaration: location.declarationKind,
        id: location.id,
        kind: location.kind,
        line: position.line,
      };
    })
    .toSorted((first, second) => {
      if (first.line !== second.line) return first.line - second.line;

      return first.column - second.column;
    });
}
