import {
  CompilerSession,
  type CompileResult,
  type CompileSessionOptions,
  type CompileSessionUpdate,
} from "@drawdown/compiler";
import { type TextChange } from "@drawdown/language";
import {
  relayout,
  type LayoutOptions,
  type LayoutState,
} from "@drawdown/layout";
import {
  builtinVocabularies,
  createRegistry,
  type CapabilityRegistry,
} from "@drawdown/schema";
import { reproject, type Direction, type ViewProjection } from "@drawdown/view";
import { viewDirection } from "./direction.ts";
import { type PipelineResult, type PipelineUpdate } from "./types.ts";

export interface PipelineSessionOptions extends CompileSessionOptions {
  readonly direction?: Direction;
}

/**
 * A long-lived presentation session: it keeps the compiler, the View
 * projection and the layout in step with text edits.
 */
export class PipelineSession {
  private readonly compiler: CompilerSession;
  private readonly registry: CapabilityRegistry;
  private readonly direction: Direction | undefined;
  private readonly layoutOptions: LayoutOptions;
  private layoutState: LayoutState | undefined;
  private current: PipelineResult;

  constructor(text: string, options: PipelineSessionOptions = {}) {
    const registry = options.registry ?? createRegistry(builtinVocabularies());

    this.registry = registry;
    this.direction = options.direction;

    this.layoutOptions =
      options.direction === undefined ? {} : { direction: options.direction };

    this.layoutState = undefined;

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

    const direction = viewDirection(compileResult.views, this.direction);

    const projection = reproject(compileResult.state.document, {
      registry: this.registry,
      direction,
    });

    const update = relayout(projection.view, undefined, this.layoutOptions);

    this.layoutState = update.state;

    return {
      ...compileResult,
      view: projection.view,
      layout: update.state.layout,
    } satisfies PipelineResult;
  }

  private apply(compileUpdate: CompileSessionUpdate) {
    const { stats: compileStats, ...compileResult } = compileUpdate;

    if (compileUpdate.state.status !== "valid") {
      this.layoutState = undefined;
      this.current = compileResult;

      return {
        ...compileResult,
        stats: {
          mode: "invalid",
          compile: compileStats,
          reusedViewItems: 0,
          rebuiltViewItems: 0,
          removedViewItems: 0,
          layout: "none",
        },
      } satisfies PipelineUpdate;
    }

    const direction = viewDirection(compileUpdate.views, this.direction);
    const previous = this.layoutState;

    const projection = reproject(
      compileUpdate.state.document,
      { registry: this.registry, direction },
      previous?.view,
    );

    const update = relayout(projection.view, previous, this.layoutOptions);

    const viewReused =
      previous !== undefined &&
      projection.rebuilt === 0 &&
      projection.removed === 0 &&
      sameViewHeader(previous.view, projection.view);

    this.layoutState = update.state;

    this.current = {
      ...compileResult,
      view: projection.view,
      layout: update.state.layout,
    };

    return {
      ...this.current,
      stats: {
        mode: pipelineMode(previous, update.geometry, viewReused),
        compile: compileStats,
        reusedViewItems: projection.reused,
        rebuiltViewItems: projection.rebuilt,
        removedViewItems: projection.removed,
        layout: update.geometry,
      },
    } satisfies PipelineUpdate;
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
    first.direction === second.direction
  );
}
