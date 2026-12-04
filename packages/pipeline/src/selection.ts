import { type ViewSpec } from "@drawdown/compiler";
import {
  isDirection,
  type Direction,
  type ViewGroup,
  type ViewSelector,
} from "@drawdown/view";

type ViewConstraintSpec = NonNullable<ViewSpec["constraints"]>;

export interface SelectedView {
  readonly id: string;
  readonly name: string;
  readonly direction: Direction;
  readonly include?: readonly ViewSelector[];
  readonly exclude?: readonly ViewSelector[];
  readonly groups?: readonly ViewGroup[];
  readonly constraints?: ViewConstraintSpec;
}

export type ViewResolution =
  | { readonly status: "selected"; readonly view: SelectedView }
  | { readonly status: "missing"; readonly selector: string };

const DEFAULT_VIEW: SelectedView = {
  id: "view-1",
  name: "View",
  direction: "down",
};

/**
 * Resolve the view a caller asked for. Without a selector the first declared
 * view is used; without any declaration the default show-everything view is
 * used. A selector matches the view name first, then the generated id.
 */
export function selectView(views: readonly ViewSpec[], selector?: string) {
  if (selector === undefined) {
    const first = views[0];

    const selected: ViewResolution = {
      status: "selected",
      view: first === undefined ? DEFAULT_VIEW : viewOf(first),
    };

    return selected;
  }

  const matched =
    views.find((view) => view.name === selector) ??
    views.find((view) => view.id === selector);

  if (matched === undefined) {
    const missing: ViewResolution = { status: "missing", selector };

    return missing;
  }

  const selected: ViewResolution = {
    status: "selected",
    view: viewOf(matched),
  };

  return selected;
}

function viewOf(spec: ViewSpec) {
  const value = spec.options["direction"];

  const selected: SelectedView = {
    id: spec.id,
    name: spec.name,
    direction: isDirection(value) ? value : "down",
    ...(spec.include === undefined ? {} : { include: spec.include }),
    ...(spec.exclude === undefined ? {} : { exclude: spec.exclude }),
    ...(spec.groups === undefined ? {} : { groups: spec.groups }),
    ...(spec.constraints === undefined
      ? {}
      : { constraints: spec.constraints }),
  };

  return selected;
}
