import { type CompileResult } from "@drawdown/compiler";
import { warning, type Diagnostic, type DiagnosticCode } from "@drawdown/core";
import { type IconResolver } from "@drawdown/icons";
import { layout, type LayoutResult } from "@drawdown/layout";
import { buildScene, type SceneGraph } from "@drawdown/renderer";
import { type CapabilityRegistry } from "@drawdown/schema";
import { resolveTheme, type Theme } from "@drawdown/theme";
import { project, type Direction, type ViewProjection } from "@drawdown/view";
import { resolveAssets } from "./assets.ts";
import { layoutOptionsOf } from "./geometry.ts";
import { selectView } from "./selection.ts";

export interface PresentOptions {
  readonly registry: CapabilityRegistry;
  readonly direction?: Direction;
  readonly theme?: Theme | string;
  readonly title?: string;
  readonly view?: string;
  /** Icon packs available to this render. */
  readonly icons?: IconResolver;
  /** Allow http(s) image URLs; default true. */
  readonly externalImages?: boolean;
}

export type PresentResult =
  | {
      readonly status: "rendered";
      readonly view: ViewProjection;
      readonly layout: LayoutResult;
      readonly scene: SceneGraph;
      readonly theme: Theme;
      readonly warnings: readonly Diagnostic[];
    }
  | { readonly status: "unrenderable" }
  | { readonly status: "unknown-view"; readonly selector: string }
  | { readonly status: "unknown-theme"; readonly selector: string };

/**
 * Project a valid compiled document, run a cold layout and build its Scene
 * Graph for one-shot use. The Scene title falls back to the graph name.
 *
 * `view` selects a named view (or its generated `view-N` id); without it the
 * first declared view is used, and the default projection is shown when the
 * document declares no view.
 */
export function present(result: CompileResult, options: PresentOptions) {
  if (result.state.status !== "valid") {
    const unrenderable: PresentResult = { status: "unrenderable" };

    return unrenderable;
  }

  const resolution = selectView(result.views, options.view);

  if (resolution.status === "missing") {
    return {
      status: "unknown-view",
      selector: resolution.selector,
    } satisfies PresentResult;
  }

  const theme = resolveTheme(result.themes, options.theme);

  if (theme.status === "unknown") {
    return {
      status: "unknown-theme",
      selector: theme.selector,
    } satisfies PresentResult;
  }

  const selected = resolution.view;
  const direction = options.direction ?? selected.direction;

  const projected = project(result.state.document, {
    registry: options.registry,
    id: selected.id,
    name: selected.name,
    direction,
    ...(selected.include === undefined ? {} : { include: selected.include }),
    ...(selected.exclude === undefined ? {} : { exclude: selected.exclude }),
    ...(selected.groups === undefined ? {} : { groups: selected.groups }),
    ...(selected.constraints === undefined
      ? {}
      : { constraints: selected.constraints }),
  });

  const assets = resolveAssets(result.state.document, projected, theme.theme);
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
        : result.locations.get(elementId)?.span;

    warnings.set(
      key,
      warning({
        code,
        message,
        ...(span === undefined ? {} : { span }),
        path: result.source.path,
      }),
    );
  };

  for (const issue of assets.issues) {
    report(issue.code, issue.message, issue.elementId);
  }

  const layoutResult = layout(projected, {
    ...layoutOptionsOf(theme.theme),
    assets: assets.assets,
  });

  const title = options.title ?? result.ast.graph?.name;

  const scene = buildScene(layoutResult, theme.theme, {
    ...(title === undefined ? {} : { title }),
    ...(options.icons === undefined ? {} : { icons: options.icons }),
    externalImages: options.externalImages ?? true,
    onWarning: (item) => report(item.code, item.message, item.elementId),
  });

  const rendered: PresentResult = {
    status: "rendered",
    view: projected,
    layout: layoutResult,
    scene,
    theme: theme.theme,
    warnings: [...warnings.values()],
  };

  return rendered;
}
