import { canonicalJson, type Id } from "@drawdown/core";
import { type ViewProjection } from "@drawdown/view";
import { pointAtHalf } from "./geometry.ts";
import {
  type LayoutEdge,
  type LayoutGroup,
  type LayoutIntent,
  type LayoutNode,
  type LayoutOptions,
  type LayoutResult,
} from "./graph.ts";
import { type NodeAssetPlan } from "./asset.ts";
import { resolveIntent } from "./intent.ts";
import { layoutScopes } from "./layered.ts";
import { layoutNodeAsset } from "./measure.ts";
import {
  type LayoutMovement,
  type LayoutSnapshot,
  type LayoutStability,
} from "./stability.ts";

export interface LayoutState {
  readonly view: ViewProjection;
  readonly layout: LayoutResult;
  readonly intent: LayoutIntent;
  /** Previous placement for stable repositioning; session-only. */
  readonly snapshot?: LayoutSnapshot;
  /** The mode that produced this state; a cold request never reuses a stable one. */
  readonly stability?: LayoutStability;
}

export interface LayoutUpdate {
  readonly state: LayoutState;
  readonly geometry: "reused" | "recomputed";
  /** Present when a previous state existed. Measured on node rectangles. */
  readonly movement?: LayoutMovement;
}

/**
 * Reuse the previous geometry when every layout input is unchanged. Otherwise
 * recompute: the stable mode (opt-in) guides layering, in-layer order and layer
 * offsets with the previous snapshot; the cold mode is the deterministic
 * reference and never reads previous coordinates.
 */
export function relayout(
  view: ViewProjection,
  previous?: LayoutState,
  options: LayoutOptions = {},
) {
  const intent = resolveIntent(view, options);

  const stability: LayoutStability =
    options.stability === "stable" ? "stable" : "cold";

  if (previous !== undefined && (previous.stability ?? "cold") === stability) {
    const unchanged =
      geometryKey(view, intent) === geometryKey(previous.view, previous.intent);

    if (unchanged) {
      const reused = resumeLayout(view, intent, previous.layout);

      if (reused !== null) {
        return {
          state: {
            view,
            layout: reused,
            intent,
            stability,
            ...(previous.snapshot === undefined
              ? {}
              : { snapshot: previous.snapshot }),
          },
          geometry: "reused",
          movement: measureMovement(previous.layout, reused),
        } satisfies LayoutUpdate;
      }
    }
  }

  const snapshot =
    stability === "stable" &&
    previous !== undefined &&
    previous.snapshot !== undefined &&
    previous.intent.direction === intent.direction
      ? previous.snapshot
      : undefined;

  const laid = layoutScopes(view, intent, snapshot);

  return {
    state: {
      view,
      layout: laid.layout,
      intent,
      stability,
      snapshot: laid.snapshot,
    },
    geometry: "recomputed",
    ...(previous === undefined
      ? {}
      : { movement: measureMovement(previous.layout, laid.layout) }),
  } satisfies LayoutUpdate;
}

function geometryKey(view: ViewProjection, intent: LayoutIntent) {
  return canonicalJson({
    direction: intent.direction,
    fontSize: intent.fontSize,
    nodeGap: intent.nodeGap,
    layerGap: intent.layerGap,
    padding: intent.padding,
    groupPadding: intent.groupPadding,
    groupTitleHeight: intent.groupTitleHeight,
    minNodeWidth: intent.minNodeWidth,
    nodeHeight: intent.nodeHeight,
    iconSize: intent.iconSize,
    iconPadding: intent.iconPadding,
    iconLabelGap: intent.iconLabelGap,
    imageWidth: intent.imageWidth,
    imageHeight: intent.imageHeight,
    assets: Object.entries(intent.assets)
      .toSorted(([first], [second]) =>
        first < second ? -1 : first > second ? 1 : 0,
      )
      .map(([id, plan]) => [id, assetGeometryKey(plan)]),
    constraints: view.constraints ?? null,
    nodes: view.nodes.map((node) => [
      node.id,
      node.parentId ?? null,
      node.label,
      node.order,
    ]),
    groups: view.groups.map((group) => [
      group.id,
      group.kind,
      group.parentId ?? null,
      group.order,
      group.memberIds,
    ]),
    edges: view.edges.map((edge) => [
      edge.id,
      edge.source,
      edge.target,
      edge.directed,
      edge.bidirectional,
      edge.order,
    ]),
  });
}

function assetGeometryKey(plan: NodeAssetPlan) {
  return plan.kind === "icon"
    ? ["icon", plan.form, plan.iconSize]
    : ["image", plan.width, plan.height];
}

function resumeLayout(
  view: ViewProjection,
  intent: LayoutIntent,
  previous: LayoutResult,
) {
  const cachedNodes = new Map(previous.nodes.map((node) => [node.id, node]));
  const cachedEdges = new Map(previous.edges.map((edge) => [edge.id, edge]));

  const cachedGroups = new Map(
    previous.groups.map((group) => [group.id, group]),
  );

  const nodes: LayoutNode[] = [];

  for (const node of view.nodes) {
    const cached = cachedNodes.get(node.id);

    if (cached === undefined) return null;

    const plan = intent.assets[node.id];

    const asset =
      plan === undefined ? undefined : layoutNodeAsset(plan, intent);

    nodes.push({
      id: node.id,
      label: node.label,
      type: node.type,
      traits: node.traits,
      ...(node.shape === undefined ? {} : { shape: node.shape }),
      ...(asset === undefined ? {} : { asset }),
      ...(node.parentId === undefined ? {} : { parentId: node.parentId }),
      order: node.order,
      x: cached.x,
      y: cached.y,
      width: cached.width,
      height: cached.height,
    });
  }

  const edges: LayoutEdge[] = [];

  for (const edge of view.edges) {
    const cached = cachedEdges.get(edge.id);

    if (cached === undefined) return null;

    const labelPoint =
      edge.label === undefined ? undefined : pointAtHalf(cached.points);

    edges.push({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      ...(edge.label === undefined ? {} : { label: edge.label }),
      directed: edge.directed,
      bidirectional: edge.bidirectional,
      points: cached.points,
      ...(labelPoint === undefined ? {} : { labelPoint }),
      order: edge.order,
    });
  }

  const groupsById = new Map(view.groups.map((group) => [group.id, group]));
  const depthById = new Map<string, number>();

  const depthOf = (id: string) => {
    const cached = depthById.get(id);

    if (cached !== undefined) return cached;

    let depth = 0;
    let current = groupsById.get(id);

    while (current?.parentId) {
      const parent = groupsById.get(current.parentId);

      if (parent === undefined) break;

      depth += 1;

      current = parent;
    }

    depthById.set(id, depth);

    return depth;
  };

  const groups: LayoutGroup[] = [];

  for (const group of view.groups.toSorted(
    (first, second) =>
      depthOf(first.id) - depthOf(second.id) || first.order - second.order,
  )) {
    const cached = cachedGroups.get(group.id);

    if (cached === undefined) continue;

    groups.push({
      id: group.id,
      label: group.label,
      ...(group.parentId === undefined ? {} : { parentId: group.parentId }),
      x: cached.x,
      y: cached.y,
      width: cached.width,
      height: cached.height,
      depth: depthOf(group.id),
      order: group.order,
    });
  }

  return {
    direction: intent.direction,
    width: previous.width,
    height: previous.height,
    nodes,
    edges,
    groups,
  } satisfies LayoutResult;
}

function measureMovement(previous: LayoutResult, next: LayoutResult) {
  const cached = new Map<Id, LayoutNode>(
    previous.nodes.map((node) => [node.id, node] as const),
  );

  const movedIds: Id[] = [];
  let kept = 0;
  let added = 0;

  for (const node of next.nodes) {
    const before = cached.get(node.id);

    if (before === undefined) {
      added += 1;

      continue;
    }

    if (
      before.x === node.x &&
      before.y === node.y &&
      before.width === node.width &&
      before.height === node.height
    ) {
      kept += 1;
    } else {
      movedIds.push(node.id);
    }
  }

  const present = new Set<Id>(next.nodes.map((node) => node.id));

  let removed = 0;

  for (const previousNode of previous.nodes) {
    if (!present.has(previousNode.id)) removed += 1;
  }

  return {
    added,
    kept,
    moved: movedIds.length,
    movedIds,
    removed,
  } satisfies LayoutMovement;
}
