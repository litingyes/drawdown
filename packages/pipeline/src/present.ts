import { type CompileResult } from "@drawdown/compiler";
import { layout, type LayoutResult } from "@drawdown/layout";
import { type CapabilityRegistry } from "@drawdown/schema";
import { project, type Direction, type ViewProjection } from "@drawdown/view";
import { viewDirection } from "./direction.ts";

export interface PresentOptions {
  readonly registry: CapabilityRegistry;
  readonly direction?: Direction;
}

export type PresentResult =
  | {
      readonly status: "rendered";
      readonly view: ViewProjection;
      readonly layout: LayoutResult;
    }
  | { readonly status: "unrenderable" };

/** Project a valid compiled document and run a cold layout for one-shot use. */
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

  const rendered: PresentResult = {
    status: "rendered",
    view,
    layout: layout(view),
  };

  return rendered;
}
