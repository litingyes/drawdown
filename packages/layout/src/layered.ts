import { type Id } from "@drawdown/core";
import { type ViewProjection } from "@drawdown/view";
import {
  boundaryPoint,
  centerOf,
  clipFromCenter,
  expandRect,
  pointAtHalf,
  round,
  unionRects,
} from "./geometry.ts";
import {
  type LayoutEdge,
  type LayoutGroup,
  type LayoutIntent,
  type LayoutNode,
  type LayoutResult,
  type Point,
  type Rect,
  type Size,
} from "./graph.ts";
import { layoutNodeAsset, nodeSizes } from "./measure.ts";
import { placeScope, type ScopePlacement } from "./placement.ts";
import { buildScopeTree, type LayoutScope } from "./scope.ts";
import { type BlockSnapshot, type LayoutSnapshot } from "./stability.ts";

export interface ScopedLayout {
  readonly layout: LayoutResult;
  readonly snapshot: LayoutSnapshot;
}

/**
 * Deterministic layered layout with compound containment.
 *
 * Semantic containment is a layout scope: a container's interior is laid out
 * first, then the container becomes one block in its parent (see
 * docs/spec/compound-layout.md). View-level groups stay flat overlays whose
 * frames are derived after placement. Direction is applied inside every scope,
 * so nested interiors never escape their frames.
 */
export function layoutLayered(view: ViewProjection, intent: LayoutIntent) {
  return layoutScopes(view, intent).layout;
}

/**
 * Lay out and record where every block landed. The snapshot is the only input
 * stable repositioning consumes; the cold result is unchanged (V1.7).
 */
export function layoutScopes(
  view: ViewProjection,
  intent: LayoutIntent,
  previous?: LayoutSnapshot,
) {
  const tree = buildScopeTree(view);
  const sizes = nodeSizes(view.nodes, intent);
  const blockSizes = new Map<Id, Size>();
  const interiors = new Map<Id, ScopePlacement>();
  const computed = new Set<Id>();
  const computing = new Set<Id>();
  const snapshotBlocks = new Map<Id, BlockSnapshot>();

  const record = (scope: LayoutScope, placement: ScopePlacement) => {
    placement.layers.forEach((layer, layerIndex) => {
      layer.forEach((id, index) => {
        snapshotBlocks.set(id, {
          scope: scope.id,
          layer: layerIndex,
          index,
          crossOffset: placement.offsets[layerIndex] ?? 0,
        });
      });
    });
  };

  const computeScope = (
    scope: LayoutScope,
    isRoot: boolean,
  ): ScopePlacement | null => {
    const blocks: Id[] = [];

    for (const id of scope.children) {
      if (tree.isGroup.has(id)) {
        const childScope = tree.scopes.get(id);

        if (childScope === undefined) continue;

        if (!computed.has(id)) {
          if (computing.has(id)) continue;

          computing.add(id);

          const placement = computeScope(childScope, false);

          computing.delete(id);

          if (placement === null) continue;

          const block = {
            width: round(placement.width + intent.groupPadding * 2),
            height: round(
              placement.height +
                intent.groupPadding * 2 +
                intent.groupTitleHeight,
            ),
          };

          computed.add(id);

          interiors.set(id, placement);

          blockSizes.set(id, block);

          sizes.set(id, block);
        }

        if (blockSizes.has(id)) blocks.push(id);
      } else if (sizes.has(id)) {
        blocks.push(id);
      }
    }

    if (!isRoot && blocks.length === 0) return null;

    const placement = placeScope({
      ids: blocks,
      sizes,
      edges: scope.edges,
      direction: intent.direction,
      nodeGap: intent.nodeGap,
      layerGap: intent.layerGap,
      scope: scope.id,
      ...(scope.constraints === undefined
        ? {}
        : { constraints: scope.constraints }),
      ...(previous === undefined ? {} : { snapshot: previous }),
    });

    record(scope, placement);

    return placement;
  };

  const rootPlacement = computeScope(tree.root, true) ?? {
    positions: new Map<Id, { x: number; y: number }>(),
    width: 0,
    height: 0,
    layers: [],
    offsets: [],
  };

  const nodeRects = new Map<Id, Rect>();
  const groupRects = new Map<Id, Rect>();

  const place = (
    scope: LayoutScope,
    placement: ScopePlacement,
    originX: number,
    originY: number,
  ) => {
    for (const id of scope.children) {
      const position = placement.positions.get(id);

      if (position === undefined) continue;

      if (tree.isGroup.has(id)) {
        const block = blockSizes.get(id);
        const interior = interiors.get(id);

        if (block === undefined || interior === undefined) continue;

        const x = round(originX + position.x);
        const y = round(originY + position.y);

        groupRects.set(id, {
          x,
          y,
          width: block.width,
          height: block.height,
        });

        const childScope = tree.scopes.get(id);

        if (childScope !== undefined) {
          place(
            childScope,
            interior,
            x + intent.groupPadding,
            y + intent.groupTitleHeight + intent.groupPadding,
          );
        }
      } else {
        const size = sizes.get(id);

        if (size === undefined) continue;

        nodeRects.set(id, {
          x: round(originX + position.x),
          y: round(originY + position.y),
          width: size.width,
          height: size.height,
        });
      }
    }
  };

  place(tree.root, rootPlacement, 0, 0);

  for (const group of view.groups) {
    if (group.kind !== "view") continue;

    const memberRects: Rect[] = [];

    for (const memberId of group.memberIds) {
      const nodeRect = nodeRects.get(memberId);

      if (nodeRect) memberRects.push(nodeRect);

      const groupRect = groupRects.get(memberId);

      if (groupRect) memberRects.push(groupRect);
    }

    const union = unionRects(memberRects);

    if (!union) continue;

    const expanded = expandRect(union, intent.groupPadding);

    groupRects.set(group.id, {
      x: round(expanded.x),
      y: round(expanded.y - intent.groupTitleHeight),
      width: round(expanded.width),
      height: round(expanded.height + intent.groupTitleHeight),
    });
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;

  for (const rect of nodeRects.values()) {
    minX = Math.min(minX, rect.x);

    minY = Math.min(minY, rect.y);
  }

  for (const rect of groupRects.values()) {
    minX = Math.min(minX, rect.x);

    minY = Math.min(minY, rect.y);
  }

  const shiftX = minX < intent.padding ? intent.padding - minX : 0;
  const shiftY = minY < intent.padding ? intent.padding - minY : 0;

  const shiftedNodes = new Map<Id, Rect>();
  const shiftedGroups = new Map<Id, Rect>();

  for (const [id, rect] of nodeRects) {
    shiftedNodes.set(
      id,
      shiftX === 0 && shiftY === 0
        ? rect
        : {
            x: round(rect.x + shiftX),
            y: round(rect.y + shiftY),
            width: rect.width,
            height: rect.height,
          },
    );
  }

  for (const [id, rect] of groupRects) {
    shiftedGroups.set(
      id,
      shiftX === 0 && shiftY === 0
        ? rect
        : {
            x: round(rect.x + shiftX),
            y: round(rect.y + shiftY),
            width: rect.width,
            height: rect.height,
          },
    );
  }

  const nodes: LayoutNode[] = view.nodes.map((node) => {
    const rect = shiftedNodes.get(node.id) ?? {
      x: intent.padding,
      y: intent.padding,
      width: 0,
      height: 0,
    };

    const plan = intent.assets[node.id];

    const asset =
      plan === undefined ? undefined : layoutNodeAsset(plan, intent);

    return {
      id: node.id,
      label: node.label,
      type: node.type,
      traits: node.traits,
      ...(node.shape === undefined ? {} : { shape: node.shape }),
      ...(asset === undefined ? {} : { asset }),
      ...(node.parentId === undefined ? {} : { parentId: node.parentId }),
      order: node.order,
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
    };
  });

  const horizontal =
    intent.direction === "right" || intent.direction === "left";

  const edges: LayoutEdge[] = [];

  for (const edge of view.edges) {
    const source = shiftedNodes.get(edge.source);
    const target = shiftedNodes.get(edge.target);

    if (!source || !target) continue;

    const points = routeEdge(
      edge.source,
      edge.target,
      source,
      target,
      edge.directed,
      horizontal,
    );

    const labelPoint =
      edge.label === undefined ? undefined : pointAtHalf(points);

    edges.push({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      ...(edge.label === undefined ? {} : { label: edge.label }),
      directed: edge.directed,
      bidirectional: edge.bidirectional,
      points,
      ...(labelPoint === undefined ? {} : { labelPoint }),
      order: edge.order,
    });
  }

  const groups: LayoutGroup[] = view.groups
    .filter((group) => shiftedGroups.has(group.id))
    .toSorted(
      (first, second) =>
        (tree.depthOf.get(first.id) ?? 0) -
          (tree.depthOf.get(second.id) ?? 0) || first.order - second.order,
    )
    .map((group) => {
      const rect = shiftedGroups.get(group.id)!;

      return {
        id: group.id,
        label: group.label,
        ...(group.parentId === undefined ? {} : { parentId: group.parentId }),
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        depth: tree.depthOf.get(group.id) ?? 0,
        order: group.order,
      };
    });

  const extents: Rect[] = [...shiftedNodes.values(), ...shiftedGroups.values()];

  const union = unionRects(extents);

  const finalWidth = union
    ? round(union.x + union.width + intent.padding)
    : round(intent.padding * 2);

  const finalHeight = union
    ? round(union.y + union.height + intent.padding)
    : round(intent.padding * 2);

  const layout: LayoutResult = {
    direction: intent.direction,
    width: Math.max(finalWidth, round(intent.padding * 2)),
    height: Math.max(finalHeight, round(intent.padding * 2)),
    nodes,
    edges,
    groups,
  };

  return {
    layout,
    snapshot: { blocks: snapshotBlocks },
  } satisfies ScopedLayout;
}

function routeEdge(
  sourceId: Id,
  targetId: Id,
  sourceRect: Rect,
  targetRect: Rect,
  directed: boolean,
  horizontal: boolean,
) {
  let points: Point[];

  if (sourceId === targetId) {
    const x = round(sourceRect.x + sourceRect.width);
    const centerY = round(sourceRect.y + sourceRect.height / 2);

    points = [
      { x, y: round(centerY - 12) },
      { x: round(x + 28), y: round(centerY - 28) },
      { x: round(x + 28), y: round(centerY + 28) },
      { x, y: round(centerY + 12) },
    ];
  } else {
    const sourceCenter = centerOf(sourceRect);
    const targetCenter = centerOf(targetRect);

    const sameLayer = horizontal
      ? Math.abs(sourceCenter.x - targetCenter.x) < 1
      : Math.abs(sourceCenter.y - targetCenter.y) < 1;

    if (!directed || sameLayer) {
      points = [
        clipFromCenter(sourceRect, targetCenter),
        clipFromCenter(targetRect, sourceCenter),
      ];
    } else if (horizontal) {
      const rightward = targetCenter.x >= sourceCenter.x;
      const start = boundaryPoint(sourceRect, rightward ? "right" : "left");
      const end = boundaryPoint(targetRect, rightward ? "left" : "right");
      const middle = round((start.x + end.x) / 2);

      points = [start, { x: middle, y: start.y }, { x: middle, y: end.y }, end];
    } else {
      const downward = targetCenter.y >= sourceCenter.y;
      const start = boundaryPoint(sourceRect, downward ? "bottom" : "top");
      const end = boundaryPoint(targetRect, downward ? "top" : "bottom");
      const middle = round((start.y + end.y) / 2);

      points = [start, { x: start.x, y: middle }, { x: end.x, y: middle }, end];
    }
  }

  return dedupePoints(points);
}

function dedupePoints(points: readonly Point[]) {
  const result: Point[] = [];

  for (const point of points) {
    const last = result[result.length - 1];

    if (!last || last.x !== point.x || last.y !== point.y) result.push(point);
  }

  return result;
}
