import { canonicalJson } from "@drawdown/core";
import { type LayoutResult } from "@drawdown/layout";
import {
  buildScene,
  type SceneGraph,
  type SceneObject,
  type SceneOptions,
} from "./scene.ts";
import { type Theme } from "@drawdown/theme";

export type ScenePatchMode = "reused" | "patched" | "rebuilt";

export interface ScenePatchOptions extends SceneOptions {
  readonly previous?: SceneGraph;
}

export interface ScenePatch {
  readonly mode: ScenePatchMode;
  readonly header: "reused" | "updated";
  readonly added: readonly string[];
  readonly updated: readonly string[];
  readonly removed: readonly string[];
  readonly order: readonly string[];
  readonly reordered: boolean;
  readonly reused: number;
}

export interface SceneUpdate {
  readonly scene: SceneGraph;
  readonly patch: ScenePatch;
}

/**
 * Build the current Scene Graph and diff it against the previous one.
 * Unchanged objects keep their previous identity; the patch lists every
 * added, updated and removed Scene object id plus the final z-order.
 */
export function patchScene(
  layout: LayoutResult,
  theme: Theme,
  options: ScenePatchOptions = {},
) {
  const { previous, ...sceneOptions } = options;
  const next = buildScene(layout, theme, sceneOptions);

  const previousObjects = new Map(
    previous?.objects.map((object) => [object.id, object]),
  );

  const objects: SceneObject[] = [];
  const added: string[] = [];
  const updated: string[] = [];
  const seen = new Set<string>();

  let reused = 0;

  for (const object of next.objects) {
    seen.add(object.id);

    const cached = previousObjects.get(object.id);

    if (
      cached !== undefined &&
      canonicalJson(cached) === canonicalJson(object)
    ) {
      objects.push(cached);

      reused += 1;

      continue;
    }

    objects.push(object);

    if (cached === undefined) {
      added.push(object.id);
    } else {
      updated.push(object.id);
    }
  }

  const removed =
    previous === undefined
      ? []
      : previous.objects
          .filter((object) => !seen.has(object.id))
          .map((object) => object.id);

  const order = next.objects.map((object) => object.id);

  const reordered =
    previous !== undefined &&
    !sameRelativeOrder(previousOrder(previous), order);

  const header =
    previous !== undefined && sameHeader(previous, next) ? "reused" : "updated";

  const mode: ScenePatchMode =
    previous === undefined
      ? "rebuilt"
      : added.length === 0 &&
          updated.length === 0 &&
          removed.length === 0 &&
          header === "reused" &&
          !reordered
        ? "reused"
        : "patched";

  return {
    scene: { ...next, objects },
    patch: {
      mode,
      header,
      added,
      updated,
      removed,
      order,
      reordered,
      reused,
    },
  } satisfies SceneUpdate;
}

function previousOrder(scene: SceneGraph) {
  return scene.objects.map((object) => object.id);
}

function sameRelativeOrder(
  previous: readonly string[],
  next: readonly string[],
) {
  const previousIds = new Set(previous);
  const nextIds = new Set(next);
  const previousSurvivors = previous.filter((id) => nextIds.has(id));
  const nextSurvivors = next.filter((id) => previousIds.has(id));

  return (
    previousSurvivors.length === nextSurvivors.length &&
    previousSurvivors.every((id, index) => id === nextSurvivors[index])
  );
}

function sameHeader(first: SceneGraph, second: SceneGraph) {
  return canonicalJson(headerOf(first)) === canonicalJson(headerOf(second));
}

function headerOf(scene: SceneGraph) {
  return [
    scene.width,
    scene.height,
    scene.background,
    scene.markerColor,
    scene.fontFamily,
    scene.title ?? null,
  ];
}
