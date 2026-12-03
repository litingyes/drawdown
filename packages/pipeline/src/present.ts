import { type CompileResult } from "@drawdown/compiler";
import { layout, type LayoutResult } from "@drawdown/layout";
import {
  buildScene,
  defaultTheme,
  type SceneGraph,
  type Theme,
} from "@drawdown/renderer";
import { type CapabilityRegistry } from "@drawdown/schema";
import { project, type Direction, type ViewProjection } from "@drawdown/view";
import { viewDirection } from "./direction.ts";

export interface PresentOptions {
  readonly registry: CapabilityRegistry;
  readonly direction?: Direction;
  readonly theme?: Theme;
  readonly title?: string;
}

export type PresentResult =
  | {
      readonly status: "rendered";
      readonly view: ViewProjection;
      readonly layout: LayoutResult;
      readonly scene: SceneGraph;
    }
  | { readonly status: "unrenderable" };

/**
 * Project a valid compiled document, run a cold layout and build its Scene
 * Graph for one-shot use. The Scene title falls back to the graph name.
 */
export function present(result: CompileResult, options: PresentOptions) {
  if (result.state.status !== "valid") {
    const unrenderable: PresentResult = { status: "unrenderable" };

    return unrenderable;
  }

  const direction = viewDirection(result.views, options.direction);

  const view = project(result.state.document, {
    registry: options.registry,
    direction,
  });

  const layoutResult = layout(view);
  const title = options.title ?? result.ast.graph?.name;

  const scene = buildScene(
    layoutResult,
    options.theme ?? defaultTheme,
    title === undefined ? {} : { title },
  );

  const rendered: PresentResult = {
    status: "rendered",
    view,
    layout: layoutResult,
    scene,
  };

  return rendered;
}
