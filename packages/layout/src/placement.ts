import { type Id } from "@drawdown/core";
import { type Direction } from "@drawdown/view";
import {
  compactLayers,
  applyAlignLayers,
  orderLayer,
  pinLayer,
} from "./constraints.ts";
import { type Size } from "./graph.ts";
import { assignBaseLayers, buildLayers } from "./layers.ts";
import { type BlockSnapshot, type LayoutSnapshot } from "./stability.ts";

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
  /** Containment group id, or null at the root; matches previous blocks. */
  readonly scope?: Id | null;
  /** Previous placement, present only in stable mode. */
  readonly snapshot?: LayoutSnapshot;
}

export interface ScopePlacement {
  readonly positions: ReadonlyMap<
    Id,
    { readonly x: number; readonly y: number }
  >;
  readonly width: number;
  readonly height: number;
  /** Final layer order after barycenter and the explicit constraints. */
  readonly layers: readonly (readonly Id[])[];
  /** Cross-axis start of every layer inside the scope content box. */
  readonly offsets: readonly number[];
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

  const scope = input.scope ?? null;
  const previous = input.snapshot;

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

  const align = constraints?.align ?? [];

  const cold = applyAlignLayers(
    ids,
    assignBaseLayers(ids, predecessors),
    predecessors,
    align,
  );

  const stableScope =
    previous !== undefined &&
    ids.some((id) => previous.blocks.get(id)?.scope === scope);

  const layerOf =
    previous === undefined
      ? cold
      : stableLayers({
          ids,
          cold,
          predecessors,
          blocks: previous.blocks,
          scope,
          allow: align.length === 0,
        });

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

  if (!stableScope) {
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
  } else if (previous !== undefined) {
    for (let index = 0; index < layers.length; index += 1) {
      layers[index] = stableOrder({
        ids,
        layer: layers[index]!,
        blocks: previous.blocks,
        scope,
      });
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

  const offsets = layers.map((layer, index) => {
    const retained =
      stableScope && previous !== undefined
        ? reusedOffset({ layer, blocks: previous.blocks, scope })
        : undefined;

    return retained ?? (maxCross - layerMetrics[index]!.cross) / 2;
  });

  const crossExtent = layerMetrics.reduce(
    (largest, metric, index) =>
      Math.max(largest, offsets[index]! + metric.cross),
    0,
  );

  const totalAxis = layerMetrics.reduce((sum, metric) => sum + metric.axis, 0);

  const axisExtent = totalAxis + layerGap * Math.max(0, layers.length - 1);

  const positions = new Map<Id, { x: number; y: number }>();
  let cursor = 0;

  for (let layerIndex = 0; layerIndex < layers.length; layerIndex += 1) {
    const layer = layers[layerIndex]!;
    const metrics = layerMetrics[layerIndex]!;
    const offset = offsets[layerIndex]!;

    const axisStart = reversed ? axisExtent - cursor - metrics.axis : cursor;

    let crossCursor = offset;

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

  const width = horizontal ? axisExtent : crossExtent;
  const height = horizontal ? crossExtent : axisExtent;

  return { positions, width, height, layers, offsets } satisfies ScopePlacement;
}

interface StableLayersInput {
  readonly ids: readonly Id[];
  readonly cold: ReadonlyMap<Id, number>;
  readonly predecessors: ReadonlyMap<string, readonly string[]>;
  readonly blocks: ReadonlyMap<Id, BlockSnapshot>;
  readonly scope: Id | null;
  readonly allow: boolean;
}

function stableLayers(input: StableLayersInput) {
  const { ids, cold, predecessors, blocks, scope, allow } = input;

  if (!allow) return new Map(cold);

  const layered = new Map<Id, number>(cold);

  const order = ids
    .map((id, index) => ({ id, index }))
    .toSorted(
      (first, second) =>
        (cold.get(first.id) ?? 0) - (cold.get(second.id) ?? 0) ||
        first.index - second.index,
    )
    .map((entry) => entry.id);

  for (const id of order) {
    const base = cold.get(id) ?? 0;
    const previous = blocks.get(id);
    const hint = previous?.scope === scope ? previous.layer : undefined;

    let wanted = hint === undefined ? base : Math.max(base, hint);

    for (const predecessor of predecessors.get(id) ?? []) {
      wanted = Math.max(wanted, (layered.get(predecessor) ?? 0) + 1);
    }

    layered.set(id, wanted);
  }

  return compactLayers(layered);
}

interface StableOrderInput {
  readonly ids: readonly Id[];
  readonly layer: readonly Id[];
  readonly blocks: ReadonlyMap<Id, BlockSnapshot>;
  readonly scope: Id | null;
}

function stableOrder(input: StableOrderInput) {
  const { ids, layer, blocks, scope } = input;

  const declaration = new Map<Id, number>(
    ids.map((id, index) => [id, index] as const),
  );

  const survivors = layer.filter((id) => blocks.get(id)?.scope === scope);

  if (survivors.length === 0) return [...layer];

  const keyOf = new Map<Id, number>();

  for (const id of layer) {
    const previous = blocks.get(id);

    if (previous?.scope === scope) {
      keyOf.set(id, previous.index * 2);

      continue;
    }

    const declaredAt = declaration.get(id) ?? 0;

    let anchor = -1;

    for (const survivor of survivors) {
      const survivorIndex = blocks.get(survivor)?.index ?? 0;

      if ((declaration.get(survivor) ?? 0) < declaredAt) {
        anchor = Math.max(anchor, survivorIndex);
      }
    }

    keyOf.set(id, anchor * 2 + 1);
  }

  return layer.toSorted(
    (first, second) =>
      (keyOf.get(first) ?? 0) - (keyOf.get(second) ?? 0) ||
      (declaration.get(first) ?? 0) - (declaration.get(second) ?? 0),
  );
}

interface ReusedOffsetInput {
  readonly layer: readonly Id[];
  readonly blocks: ReadonlyMap<Id, BlockSnapshot>;
  readonly scope: Id | null;
}

function reusedOffset(input: ReusedOffsetInput) {
  const { layer, blocks, scope } = input;

  const values = new Set<number>();

  for (const id of layer) {
    const previous = blocks.get(id);

    if (previous?.scope === scope) values.add(previous.crossOffset);
  }

  if (values.size !== 1) return undefined;

  for (const value of values) return value;

  return undefined;
}
