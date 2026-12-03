import { type ViewProjection } from "@drawdown/view";
import { type LayoutEngine, type LayoutOptions } from "./graph.ts";
import { resolveIntent } from "./intent.ts";
import { layoutLayered } from "./layered.ts";

export const layeredEngine: LayoutEngine = {
  id: "layered",
  layout: (view: ViewProjection, intent) => layoutLayered(view, intent),
};

export function layout(view: ViewProjection, options: LayoutOptions = {}) {
  return layeredEngine.layout(view, resolveIntent(view, options));
}
