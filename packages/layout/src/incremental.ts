import { canonicalJson } from "@drawdown/core";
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
import { resolveIntent } from "./intent.ts";
import { layoutLayered } from "./layered.ts";

export interface LayoutState {
  readonly view: ViewProjection;
  readonly layout: LayoutResult;
  readonly intent: LayoutIntent;
}

export interface LayoutUpdate {
  readonly state: LayoutState;
  readonly geometry: "reused" | "recomputed";
}

/**
 * Reuse the previous geometry when every layout input is unchanged, otherwise
 * recompute the full deterministic layout. This never guides layout with old
 * coordinates; stable repositioning belongs to a later milestone.
 */
export function relayout(
  view: ViewProjection,
  previous?: LayoutState,
  options: LayoutOptions = {},
) {
  const intent = resolveIntent(view, options);

  if (previous !== undefined) {
    const unchanged =
      geometryKey(view, intent) === geometryKey(previous.view, previous.intent);

    if (unchanged) {
      const reused = resumeLayout(view, intent, previous.layout);

      if (reused !== null) {
        return {
          state: { view, layout: reused, intent },
          geometry: "reused",
        } satisfies LayoutUpdate;
      }
    }
  }

  return {
    state: { view, layout: layoutLayered(view, intent), intent },
    geometry: "recomputed",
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

    nodes.push({
      id: node.id,
      label: node.label,
      type: node.type,
      traits: node.traits,
      ...(node.shape === undefined ? {} : { shape: node.shape }),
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
