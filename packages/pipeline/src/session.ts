import {
  CompilerSession,
  type CompileResult,
  type CompileSessionOptions,
  type CompileSessionUpdate,
} from "@drawdown/compiler";
import {
  canonicalJson,
  warning,
  type Diagnostic,
  type DiagnosticCode,
} from "@drawdown/core";
import { type IconResolver } from "@drawdown/icons";
import { type TextChange } from "@drawdown/language";
import {
  relayout,
  type LayoutStability,
  type LayoutState,
} from "@drawdown/layout";
import {
  buildScene,
  patchScene,
  type SceneGraph,
  type SceneWarning,
} from "@drawdown/renderer";
import {
  builtinVocabularies,
  createRegistry,
  type CapabilityRegistry,
} from "@drawdown/schema";
import { resolveTheme, type Theme } from "@drawdown/theme";
import { reproject, type Direction, type ViewProjection } from "@drawdown/view";
import { resolveAssets, type AssetIssue } from "./assets.ts";
import { layoutOptionsOf } from "./geometry.ts";
import { selectView, type SelectedView } from "./selection.ts";
import { type PipelineResult, type PipelineUpdate } from "./types.ts";

export interface PipelineSessionOptions extends CompileSessionOptions {
  readonly direction?: Direction;
  readonly theme?: Theme | string;
  readonly title?: string;
  readonly view?: string;
  /** Opt into stable repositioning between edits; default "cold". */
  readonly stability?: LayoutStability;
  /** Icon packs available to every render of this session. */
  readonly icons?: IconResolver;
  /** Allow http(s) image URLs; default true. */
  readonly externalImages?: boolean;
}

/**
 * A long-lived presentation session: it keeps the compiler, the View
 * projection, the layout and the Scene Graph in step with text edits.
 */
export class PipelineSession {
  private readonly compiler: CompilerSession;
  private readonly registry: CapabilityRegistry;
  private readonly direction: Direction | undefined;
  private readonly viewSelector: string | undefined;
  private readonly themeOption: Theme | string | undefined;
  private readonly title: string | undefined;
  private readonly stability: LayoutStability;
  private readonly icons: IconResolver | undefined;
  private readonly externalImages: boolean;
  private layoutState: LayoutState | undefined;
  private sceneState: SceneGraph | undefined;
  private current: PipelineResult;

  constructor(text: string, options: PipelineSessionOptions = {}) {
    const registry = options.registry ?? createRegistry(builtinVocabularies());

    this.registry = registry;
    this.direction = options.direction;
    this.viewSelector = options.view;
    this.themeOption = options.theme;
    this.title = options.title;
    this.stability = options.stability ?? "cold";
    this.icons = options.icons;
    this.externalImages = options.externalImages ?? true;

    this.layoutState = undefined;
    this.sceneState = undefined;

    this.compiler = new CompilerSession(text, {
      strict: options.strict,
      documentId: options.documentId,
      registry,
      path: options.path,
    });

    this.current = this.initial(this.compiler.result);
  }

  get text() {
    return this.compiler.text;
  }

  get result() {
    return this.current;
  }

  get graph() {
    return this.compiler.graph;
  }

  update(change: TextChange) {
    return this.apply(this.compiler.update(change));
  }

  setText(text: string) {
    return this.apply(this.compiler.setText(text));
  }

  private initial(compileResult: CompileResult) {
    if (compileResult.state.status !== "valid") return compileResult;

    const resolution = selectView(compileResult.views, this.viewSelector);

    if (resolution.status === "missing") {
      this.layoutState = undefined;
      this.sceneState = undefined;

      return {
        ...compileResult,
        viewError: {
          code: "unknown-view",
          selector: resolution.selector,
        },
      } satisfies PipelineResult;
    }

    const theme = resolveTheme(compileResult.themes, this.themeOption);

    if (theme.status === "unknown") {
      this.layoutState = undefined;
      this.sceneState = undefined;

      return {
        ...compileResult,
        themeError: {
          code: "unknown-theme",
          selector: theme.selector,
        },
      } satisfies PipelineResult;
    }

    const direction = this.direction ?? resolution.view.direction;

    const projection = reproject(
      compileResult.state.document,
      this.projectionOptions(resolution.view, direction),
    );

    const assets = resolveAssets(
      compileResult.state.document,
      projection.view,
      theme.theme,
    );

    const sink = this.warningSink(compileResult);

    const update = relayout(
      projection.view,
      undefined,
      this.layoutOptions(theme.theme, assets.assets),
    );

    this.reportIssues(sink.report, assets.issues);

    const scene = buildScene(
      update.state.layout,
      theme.theme,
      this.sceneOptions(compileResult, sink.report),
    );

    this.layoutState = update.state;
    this.sceneState = scene;

    return {
      ...compileResult,
      theme: theme.theme,
      view: projection.view,
      layout: update.state.layout,
      scene,
      warnings: [...sink.warnings.values()],
    } satisfies PipelineResult;
  }

  private projectionOptions(view: SelectedView, direction: Direction) {
    return {
      registry: this.registry,
      id: view.id,
      name: view.name,
      direction,
      ...(view.include === undefined ? {} : { include: view.include }),
      ...(view.exclude === undefined ? {} : { exclude: view.exclude }),
      ...(view.groups === undefined ? {} : { groups: view.groups }),
      ...(view.constraints === undefined
        ? {}
        : { constraints: view.constraints }),
    };
  }

  private layoutOptions(
    theme: Theme,
    assets: Awaited<ReturnType<typeof resolveAssets>>["assets"],
  ) {
    return {
      ...layoutOptionsOf(theme),
      assets,
      stability: this.stability,
    };
  }

  private warningSink(compileResult: CompileResult) {
    const warnings = new Map<string, Diagnostic>();

    const report = (
      code: DiagnosticCode,
      message: string,
      elementId?: string,
    ) => {
      const key = `${code}|${message}`;

      if (warnings.has(key)) return;

      const span =
        elementId === undefined
          ? undefined
          : compileResult.locations.get(elementId)?.span;

      warnings.set(
        key,
        warning({
          code,
          message,
          ...(span === undefined ? {} : { span }),
          path: compileResult.source.path,
        }),
      );
    };

    return { warnings, report };
  }

  private reportIssues(
    report: (code: DiagnosticCode, message: string, elementId?: string) => void,
    issues: readonly AssetIssue[],
  ) {
    for (const issue of issues) {
      report(issue.code, issue.message, issue.elementId);
    }
  }

  private apply(compileUpdate: CompileSessionUpdate) {
    const { stats: compileStats, ...compileResult } = compileUpdate;

    if (compileUpdate.state.status !== "valid") {
      this.layoutState = undefined;
      this.sceneState = undefined;
      this.current = compileResult;

      const update: PipelineUpdate = {
        ...compileResult,
        scene: undefined,
        scenePatch: undefined,
        stats: {
          mode: "invalid",
          compile: compileStats,
          reusedViewItems: 0,
          rebuiltViewItems: 0,
          removedViewItems: 0,
          layout: "none",
          scene: "none",
          reusedSceneObjects: 0,
          rebuiltSceneObjects: 0,
          removedSceneObjects: 0,
          movedLayoutObjects: 0,
          keptLayoutObjects: 0,
        },
      };

      return update;
    }

    const resolution = selectView(compileUpdate.views, this.viewSelector);

    if (resolution.status === "missing") {
      this.layoutState = undefined;
      this.sceneState = undefined;

      const missing = {
        ...compileResult,
        viewError: {
          code: "unknown-view",
          selector: resolution.selector,
        },
      } satisfies PipelineResult;

      this.current = missing;

      const update: PipelineUpdate = {
        ...missing,
        scene: undefined,
        scenePatch: undefined,
        stats: {
          mode: "no-view",
          compile: compileStats,
          reusedViewItems: 0,
          rebuiltViewItems: 0,
          removedViewItems: 0,
          layout: "none",
          scene: "none",
          reusedSceneObjects: 0,
          rebuiltSceneObjects: 0,
          removedSceneObjects: 0,
          movedLayoutObjects: 0,
          keptLayoutObjects: 0,
        },
      };

      return update;
    }

    const theme = resolveTheme(compileUpdate.themes, this.themeOption);

    if (theme.status === "unknown") {
      this.layoutState = undefined;
      this.sceneState = undefined;

      const missingTheme = {
        ...compileResult,
        themeError: {
          code: "unknown-theme",
          selector: theme.selector,
        },
      } satisfies PipelineResult;

      this.current = missingTheme;

      const update: PipelineUpdate = {
        ...missingTheme,
        scene: undefined,
        scenePatch: undefined,
        stats: {
          mode: "no-theme",
          compile: compileStats,
          reusedViewItems: 0,
          rebuiltViewItems: 0,
          removedViewItems: 0,
          layout: "none",
          scene: "none",
          reusedSceneObjects: 0,
          rebuiltSceneObjects: 0,
          removedSceneObjects: 0,
          movedLayoutObjects: 0,
          keptLayoutObjects: 0,
        },
      };

      return update;
    }

    const direction = this.direction ?? resolution.view.direction;
    const previous = this.layoutState;
    const previousScene = this.sceneState;

    const projection = reproject(
      compileUpdate.state.document,
      this.projectionOptions(resolution.view, direction),
      previous?.view,
    );

    const assets = resolveAssets(
      compileUpdate.state.document,
      projection.view,
      theme.theme,
    );

    const sink = this.warningSink(compileResult);

    const update = relayout(
      projection.view,
      previous,
      this.layoutOptions(theme.theme, assets.assets),
    );

    this.reportIssues(sink.report, assets.issues);

    const scene = patchScene(update.state.layout, theme.theme, {
      ...this.sceneOptions(compileResult, sink.report),
      ...(previousScene === undefined ? {} : { previous: previousScene }),
    });

    const viewReused =
      previous !== undefined &&
      projection.rebuilt === 0 &&
      projection.removed === 0 &&
      sameViewHeader(previous.view, projection.view);

    this.layoutState = update.state;
    this.sceneState = scene.scene;

    this.current = {
      ...compileResult,
      theme: theme.theme,
      view: projection.view,
      layout: update.state.layout,
      scene: scene.scene,
      warnings: [...sink.warnings.values()],
    };

    const result: PipelineUpdate = {
      ...this.current,
      scenePatch: scene.patch,
      ...(update.movement === undefined ? {} : { movement: update.movement }),
      stats: {
        mode: pipelineMode(previous, update.geometry, viewReused),
        compile: compileStats,
        reusedViewItems: projection.reused,
        rebuiltViewItems: projection.rebuilt,
        removedViewItems: projection.removed,
        layout: update.geometry,
        scene: scene.patch.mode,
        reusedSceneObjects: scene.patch.reused,
        rebuiltSceneObjects:
          scene.patch.added.length + scene.patch.updated.length,
        removedSceneObjects: scene.patch.removed.length,
        movedLayoutObjects: update.movement?.moved ?? 0,
        keptLayoutObjects: update.movement?.kept ?? 0,
      },
    };

    return result;
  }

  private sceneOptions(
    compileResult: CompileResult,
    report: (code: DiagnosticCode, message: string, elementId?: string) => void,
  ) {
    const title = this.title ?? compileResult.ast.graph?.name;

    return {
      ...(title === undefined ? {} : { title }),
      ...(this.icons === undefined ? {} : { icons: this.icons }),
      externalImages: this.externalImages,
      onWarning: (item: SceneWarning) =>
        report(item.code, item.message, item.elementId),
    };
  }
}

function pipelineMode(
  previous: LayoutState | undefined,
  geometry: "reused" | "recomputed",
  viewReused: boolean,
) {
  if (previous === undefined) return "full";

  if (geometry === "recomputed") return "relaid";

  if (viewReused) return "cached";

  return "projected";
}

function sameViewHeader(first: ViewProjection, second: ViewProjection) {
  return (
    first.id === second.id &&
    first.name === second.name &&
    first.direction === second.direction &&
    canonicalJson(first.constraints ?? null) ===
      canonicalJson(second.constraints ?? null)
  );
}
