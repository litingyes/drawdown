import { type Id } from "@drawdown/core";
import { type Direction } from "@drawdown/view";
import { applyAlignLayers, orderLayer, pinLayer } from "./constraints.ts";
import { type Size } from "./graph.ts";
import { assignBaseLayers, buildLayers } from "./layers.ts";

export interface PlacementEdge {
  readonly source: Id;
  readonly target: Id;
  readonly directed: boolean;
  readonly bidirectional: boolean;
}

export interface PlacementConstraints {
  readonly align: readonly (readonly Id[])[];
  readonly order: readonly (readonly [Id, Id])[];
  readonly pin: readonly {
    readonly id: Id;
    readonly side: "start" | "end";
  }[];
}

export interface PlacementInput {
  readonly ids: readonly Id[];
  readonly sizes: ReadonlyMap<Id, Size>;
  readonly edges: readonly PlacementEdge[];
  readonly direction: Direction;
  readonly nodeGap: number;
  readonly layerGap: number;
  readonly constraints?: PlacementConstraints;
}

export interface ScopePlacement {
  readonly positions: ReadonlyMap<
    Id,
    { readonly x: number; readonly y: number }
  >;
  readonly width: number;
  readonly height: number;
}

function pushNeighbor(map: Map<string, string[]>, key: string, value: string) {
  const list = map.get(key);

  if (list) list.push(value);
  else map.set(key, [value]);
}

/**
 * Deterministic layered placement of one scope.
 *
 * This is the single-level half of the compound engine: it knows nothing about
 * containment, padding or the canvas, and it never mirrors coordinates
 * globally. Positions start at the scope's content origin `(0, 0)`; a reversed
 * direction mirrors the flow axis inside the scope so nested interiors stay
 * inside their frames.
 */
export function placeScope(input: PlacementInput) {
  const { ids, sizes, edges, direction, nodeGap, layerGap, constraints } =
    input;

  const predecessors = new Map<string, string[]>();
  const successors = new Map<string, string[]>();

  for (const edge of edges) {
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

  const layerOf = applyAlignLayers(
    ids,
    assignBaseLayers(ids, predecessors),
    predecessors,
    constraints?.align ?? [],
  );

  const layers = buildLayers(ids, layerOf);

  const orderOf = new Map<string, number>();

  ids.forEach((id, index) => orderOf.set(id, index));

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

  if (constraints !== undefined) {
    for (const layer of layers) {
      orderLayer(layer, constraints.order);

      pinLayer(layer, constraints.pin);
    }
  }

  const horizontal = direction === "right" || direction === "left";

  const reversed = direction === "left" || direction === "up";

  const layerMetrics = layers.map((layer) => {
    let axis = 0;
    let cross = 0;

    layer.forEach((id, index) => {
      const size = sizes.get(id) ?? { width: 0, height: 0 };

      if (horizontal) {
        axis = Math.max(axis, size.width);

        cross += size.height + (index === 0 ? 0 : nodeGap);
      } else {
        axis = Math.max(axis, size.height);

        cross += size.width + (index === 0 ? 0 : nodeGap);
      }
    });

    return { axis, cross };
  });

  const maxCross = layerMetrics.reduce(
    (largest, metric) => Math.max(largest, metric.cross),
    0,
  );

  const totalAxis = layerMetrics.reduce((sum, metric) => sum + metric.axis, 0);

  const axisExtent = totalAxis + layerGap * Math.max(0, layers.length - 1);

  const positions = new Map<Id, { x: number; y: number }>();
  let cursor = 0;

  for (let layerIndex = 0; layerIndex < layers.length; layerIndex += 1) {
    const layer = layers[layerIndex]!;
    const metrics = layerMetrics[layerIndex]!;

    const axisStart = reversed ? axisExtent - cursor - metrics.axis : cursor;

    let crossCursor = (maxCross - metrics.cross) / 2;

    for (const id of layer) {
      const size = sizes.get(id) ?? { width: 0, height: 0 };

      if (horizontal) {
        positions.set(id, {
          x: axisStart + (metrics.axis - size.width) / 2,
          y: crossCursor,
        });

        crossCursor += size.height + nodeGap;
      } else {
        positions.set(id, {
          x: crossCursor,
          y: axisStart + (metrics.axis - size.height) / 2,
        });

        crossCursor += size.width + nodeGap;
      }
    }

    cursor += metrics.axis;

    if (layerIndex < layers.length - 1) cursor += layerGap;
  }

  const width = horizontal ? axisExtent : maxCross;
  const height = horizontal ? maxCross : axisExtent;

  return { positions, width, height } satisfies ScopePlacement;
}
