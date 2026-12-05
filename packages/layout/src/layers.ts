import { type Id } from "@drawdown/core";

export function assignBaseLayers(
  ids: readonly Id[],
  predecessors: ReadonlyMap<string, string[]>,
) {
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

  for (const id of ids) assignLayer(id);

  return layerOf;
}

export function buildLayers(
  ids: readonly Id[],
  layerOf: ReadonlyMap<string, number>,
) {
  let layerCount = 0;

  for (const layer of layerOf.values())
    layerCount = Math.max(layerCount, layer + 1);

  const layers: string[][] = Array.from(
    { length: Math.max(layerCount, 1) },
    () => [],
  );

  for (const id of ids) {
    const layer = layerOf.get(id) ?? 0;

    layers[layer]!.push(id);
  }

  return layers;
}
