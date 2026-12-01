import { type ViewProjection } from "@drawdown/view";
import { DEFAULT_INTENT, type LayoutOptions } from "./graph.ts";

export function resolveIntent(
  view: ViewProjection,
  options: LayoutOptions = {},
) {
  return {
    direction: options.direction ?? view.direction,
    nodeGap: options.nodeGap ?? DEFAULT_INTENT.nodeGap,
    layerGap: options.layerGap ?? DEFAULT_INTENT.layerGap,
    padding: options.padding ?? DEFAULT_INTENT.padding,
    groupPadding: options.groupPadding ?? DEFAULT_INTENT.groupPadding,
    groupTitleHeight:
      options.groupTitleHeight ?? DEFAULT_INTENT.groupTitleHeight,
  };
}
