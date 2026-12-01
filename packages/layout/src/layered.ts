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
  type Point,
  type Rect,
  type Size,
} from "./graph.ts";
import { nodeSize } from "./measure.ts";

interface Positioned {
  readonly x: number;
  readonly y: number;
}

function pushNeighbor(map: Map<string, string[]>, key: string, value: string) {
  const list = map.get(key);

  if (list) list.push(value);
  else map.set(key, [value]);
}

/**
 * Deterministic layered layout (a compact Sugiyama-style pipeline):
 * layer assignment by longest path, barycenter ordering, then coordinates.
 *
 * Containment is rendered by deriving group boxes from their members; V1 does
 * not reserve space for groups during layering (compound layout is deferred,
 * see docs/rfc/0005-view-layout.md).
 */
export function layoutLayered(view: ViewProjection, intent: LayoutIntent) {
  const sizes = new Map<string, Size>();

  for (const node of view.nodes) sizes.set(node.id, nodeSize(node.label));

  const predecessors = new Map<string, string[]>();
  const successors = new Map<string, string[]>();

  for (const edge of view.edges) {
    if (
      (!edge.directed && !edge.bidirectional) ||
      edge.source === edge.target
    ) {
      continue;
    }

    if (!sizes.has(edge.source) || !sizes.has(edge.target)) continue;

    pushNeighbor(predecessors, edge.target, edge.source);

    pushNeighbor(successors, edge.source, edge.target);
  }

  const layerOf = new Map<string, number>();
  const visiting = new Set<string>();

  const assignLayer = (id: string): number => {
    const cached = layerOf.get(id);

    if (cached !== undefined) return cached;

    if (visiting.has(id)) return 0;

    visiting.add(id);

    let layer = 0;

    for (const predecessor of predecessors.get(id) ?? []) {
      const candidate = assignLayer(predecessor) + 1;

      if (candidate > layer) layer = candidate;
    }

    visiting.delete(id);

    layerOf.set(id, layer);

    return layer;
  };

  for (const node of view.nodes) assignLayer(node.id);

  let layerCount = 0;

  for (const layer of layerOf.values())
    layerCount = Math.max(layerCount, layer + 1);

  const layers: string[][] = Array.from(
    { length: Math.max(layerCount, 1) },
    () => [],
  );

  for (const node of view.nodes) {
    const layer = layerOf.get(node.id) ?? 0;

    layers[layer]!.push(node.id);
  }

  const orderOf = new Map<string, number>();

  view.nodes.forEach((node, index) => orderOf.set(node.id, index));

  const indexInLayer = new Map<string, number>();

  const updateIndexes = () => {
    for (const layer of layers) {
      layer.forEach((id, index) => indexInLayer.set(id, index));
    }
  };

  updateIndexes();

  const barycenter = (id: string, neighbors: ReadonlyMap<string, string[]>) => {
    const list = neighbors.get(id);

    if (!list || list.length === 0) return indexInLayer.get(id) ?? 0;

    let sum = 0;

    for (const neighbor of list) sum += indexInLayer.get(neighbor) ?? 0;

    return sum / list.length;
  };

  for (let pass = 0; pass < 4; pass += 1) {
    const downward = pass % 2 === 0;
    const indices: number[] = [];

    for (let index = 0; index < layers.length; index += 1) {
      indices.push(downward ? index : layers.length - 1 - index);
    }

    for (const layerIndex of indices) {
      const layer = layers[layerIndex]!;
      const neighborMap = downward ? predecessors : successors;

      layer.sort((first, second) => {
        const difference =
          barycenter(first, neighborMap) - barycenter(second, neighborMap);

        if (Math.abs(difference) > 1e-9) return difference;

        return (orderOf.get(first) ?? 0) - (orderOf.get(second) ?? 0);
      });

      updateIndexes();
    }
  }

  const horizontal =
    intent.direction === "right" || intent.direction === "left";

  const reversed = intent.direction === "left" || intent.direction === "up";

  const layerMetrics = layers.map((layer) => {
    let axis = 0;
    let cross = 0;

    layer.forEach((id, index) => {
      const size = sizes.get(id) ?? { width: 0, height: 0 };

      if (horizontal) {
        axis = Math.max(axis, size.width);

        cross += size.height + (index === 0 ? 0 : intent.nodeGap);
      } else {
        axis = Math.max(axis, size.height);

        cross += size.width + (index === 0 ? 0 : intent.nodeGap);
      }
    });

    return { axis, cross };
  });

  const maxCross = Math.max(0, ...layerMetrics.map((metric) => metric.cross));
  const positions = new Map<string, Positioned>();
  let axisCursor = intent.padding;

  for (let layerIndex = 0; layerIndex < layers.length; layerIndex += 1) {
    const layer = layers[layerIndex]!;
    const metrics = layerMetrics[layerIndex]!;
    const crossStart = intent.padding + (maxCross - metrics.cross) / 2;
    let crossCursor = crossStart;

    for (const id of layer) {
      const size = sizes.get(id) ?? { width: 0, height: 0 };

      if (horizontal) {
        positions.set(id, {
          x: axisCursor + (metrics.axis - size.width) / 2,
          y: crossCursor,
        });

        crossCursor += size.height + intent.nodeGap;
      } else {
        positions.set(id, {
          x: crossCursor,
          y: axisCursor + (metrics.axis - size.height) / 2,
        });

        crossCursor += size.width + intent.nodeGap;
      }
    }

    axisCursor += metrics.axis;

    if (layerIndex < layers.length - 1) axisCursor += intent.layerGap;
  }

  const totalAxis = axisCursor + intent.padding;
  const totalCross = maxCross + intent.padding * 2;
  const width = round(horizontal ? totalAxis : totalCross);
  const height = round(horizontal ? totalCross : totalAxis);

  const nodes: LayoutNode[] = view.nodes.map((node) => {
    const size = sizes.get(node.id) ?? { width: 0, height: 0 };

    const position = positions.get(node.id) ?? {
      x: intent.padding,
      y: intent.padding,
    };

    const x = reversed
      ? horizontal
        ? width - position.x - size.width
        : position.x
      : position.x;

    const y = reversed
      ? horizontal
        ? position.y
        : height - position.y - size.height
      : position.y;

    return {
      id: node.id,
      label: node.label,
      type: node.type,
      traits: node.traits,
      ...(node.shape === undefined ? {} : { shape: node.shape }),
      ...(node.parentId === undefined ? {} : { parentId: node.parentId }),
      order: node.order,
      x: round(x),
      y: round(y),
      width: size.width,
      height: size.height,
    };
  });

  const nodeRects = new Map<string, Rect>(
    nodes.map((node) => [
      node.id,
      { x: node.x, y: node.y, width: node.width, height: node.height },
    ]),
  );

  const groupDepth = (id: string) => {
    const groupById = new Map(view.groups.map((group) => [group.id, group]));
    let depth = 0;
    let current = groupById.get(id);

    while (current?.parentId) {
      const parent = groupById.get(current.parentId);

      if (!parent) break;

      depth += 1;

      current = parent;
    }

    return depth;
  };

  const groupRects = new Map<string, Rect>();
  const groups: LayoutGroup[] = [];

  const sortedGroups = view.groups.toSorted(
    (first, second) =>
      groupDepth(second.id) - groupDepth(first.id) ||
      first.order - second.order,
  );

  for (const group of sortedGroups) {
    const memberRects: Rect[] = [];

    for (const memberId of group.memberIds) {
      const nodeRect = nodeRects.get(memberId);

      if (nodeRect) memberRects.push(nodeRect);

      const childGroup = groupRects.get(memberId);

      if (childGroup) memberRects.push(childGroup);
    }

    const union = unionRects(memberRects);

    if (!union) continue;

    const expanded = expandRect(union, intent.groupPadding);

    const rect: Rect = {
      x: round(expanded.x),
      y: round(expanded.y - intent.groupTitleHeight),
      width: round(expanded.width),
      height: round(expanded.height + intent.groupTitleHeight),
    };

    groupRects.set(group.id, rect);

    groups.push({
      id: group.id,
      label: group.label,
      ...(group.parentId === undefined ? {} : { parentId: group.parentId }),
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      depth: groupDepth(group.id),
      order: group.order,
    });
  }

  groups.sort(
    (first, second) => first.depth - second.depth || first.order - second.order,
  );

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;

  for (const node of nodes) {
    minX = Math.min(minX, node.x);

    minY = Math.min(minY, node.y);
  }

  for (const group of groups) {
    minX = Math.min(minX, group.x);

    minY = Math.min(minY, group.y);
  }

  const shiftX = minX < intent.padding ? intent.padding - minX : 0;
  const shiftY = minY < intent.padding ? intent.padding - minY : 0;

  const shiftedNodes: LayoutNode[] =
    shiftX === 0 && shiftY === 0
      ? nodes
      : nodes.map((node) => ({
          ...node,
          x: round(node.x + shiftX),
          y: round(node.y + shiftY),
        }));

  const shiftedGroups: LayoutGroup[] =
    shiftX === 0 && shiftY === 0
      ? groups
      : groups.map((group) => ({
          ...group,
          x: round(group.x + shiftX),
          y: round(group.y + shiftY),
        }));

  const shiftedById = new Map(shiftedNodes.map((node) => [node.id, node]));

  const edges: LayoutEdge[] = [];

  for (const edge of view.edges) {
    const source = shiftedById.get(edge.source);
    const target = shiftedById.get(edge.target);

    if (!source || !target) continue;

    const sourceRect = rectOf(source);
    const targetRect = rectOf(target);
    let points: Point[];

    if (source.id === target.id) {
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

      if (!edge.directed || sameLayer) {
        points = [
          clipFromCenter(sourceRect, targetCenter),
          clipFromCenter(targetRect, sourceCenter),
        ];
      } else if (horizontal) {
        const rightward = targetCenter.x >= sourceCenter.x;
        const start = boundaryPoint(sourceRect, rightward ? "right" : "left");
        const end = boundaryPoint(targetRect, rightward ? "left" : "right");
        const middle = round((start.x + end.x) / 2);

        points = [
          start,
          { x: middle, y: start.y },
          { x: middle, y: end.y },
          end,
        ];
      } else {
        const downward = targetCenter.y >= sourceCenter.y;
        const start = boundaryPoint(sourceRect, downward ? "bottom" : "top");
        const end = boundaryPoint(targetRect, downward ? "top" : "bottom");
        const middle = round((start.y + end.y) / 2);

        points = [
          start,
          { x: start.x, y: middle },
          { x: end.x, y: middle },
          end,
        ];
      }
    }

    points = dedupePoints(points);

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

  const extents: Rect[] = [
    ...shiftedNodes.map(rectOf),
    ...shiftedGroups.map((group) => ({
      x: group.x,
      y: group.y,
      width: group.width,
      height: group.height,
    })),
  ];

  const union = unionRects(extents);

  const finalWidth = union
    ? round(union.x + union.width + intent.padding)
    : round(intent.padding * 2);

  const finalHeight = union
    ? round(union.y + union.height + intent.padding)
    : round(intent.padding * 2);

  return {
    direction: intent.direction,
    width: Math.max(finalWidth, round(intent.padding * 2)),
    height: Math.max(finalHeight, round(intent.padding * 2)),
    nodes: shiftedNodes,
    edges,
    groups: shiftedGroups,
  };
}

function rectOf(node: LayoutNode) {
  return { x: node.x, y: node.y, width: node.width, height: node.height };
}

function dedupePoints(points: readonly Point[]) {
  const result: Point[] = [];

  for (const point of points) {
    const last = result[result.length - 1];

    if (!last || last.x !== point.x || last.y !== point.y) result.push(point);
  }

  return result;
}
