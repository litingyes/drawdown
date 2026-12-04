import { type ViewProjection } from "@drawdown/view";

export function applyAlignLayers(
  view: ViewProjection,
  base: ReadonlyMap<string, number>,
  predecessors: ReadonlyMap<string, string[]>,
) {
  const align = view.constraints?.align ?? [];

  if (align.length === 0) return new Map(base);

  const parent = new Map<string, string>();

  const rootOf = (id: string) => {
    let current = id;
    let next = parent.get(current);

    while (next !== undefined && next !== current) {
      current = next;

      next = parent.get(current);
    }

    return current;
  };

  const members = new Set<string>();

  for (const group of align) {
    const ids = group.filter((id) => base.has(id));
    const first = ids[0];

    if (first === undefined) continue;

    members.add(first);

    for (const id of ids.slice(1)) {
      members.add(id);

      const firstRoot = rootOf(first);
      const idRoot = rootOf(id);

      if (firstRoot !== idRoot) parent.set(idRoot, firstRoot);
    }
  }

  const targets = new Map<string, number>();

  for (const id of members) {
    const root = rootOf(id);
    const layer = base.get(id) ?? 0;

    targets.set(root, Math.max(targets.get(root) ?? 0, layer));
  }

  const layerOf = new Map(base);

  for (const id of members) layerOf.set(id, targets.get(rootOf(id)) ?? 0);

  const rounds = view.nodes.length;

  for (let pass = 0; pass < rounds; pass += 1) {
    let changed = false;

    for (const node of view.nodes) {
      if (members.has(node.id)) continue;

      let wanted = layerOf.get(node.id) ?? 0;

      for (const predecessor of predecessors.get(node.id) ?? []) {
        wanted = Math.max(wanted, (layerOf.get(predecessor) ?? 0) + 1);
      }

      if (wanted !== (layerOf.get(node.id) ?? 0)) {
        layerOf.set(node.id, wanted);

        changed = true;
      }
    }

    if (!changed) break;
  }

  return compactLayers(layerOf);
}

function compactLayers(layerOf: ReadonlyMap<string, number>) {
  const values = [...new Set(layerOf.values())].toSorted((a, b) => a - b);

  const indexes = new Map(
    values.map((value, index) => [value, index] as const),
  );

  const compacted = new Map<string, number>();

  for (const [id, layer] of layerOf) {
    compacted.set(id, indexes.get(layer) ?? 0);
  }

  return compacted;
}

export function orderLayer(
  ids: string[],
  pairs: readonly (readonly [string, string])[],
) {
  for (const [first, second] of pairs) {
    const from = ids.indexOf(first);
    const to = ids.indexOf(second);

    if (from < 0 || to < 0 || from < to) continue;

    ids.splice(from, 1);

    ids.splice(ids.indexOf(second), 0, first);
  }
}

export function pinLayer(
  ids: string[],
  pins: readonly {
    readonly id: string;
    readonly side: "start" | "end";
  }[],
) {
  if (pins.length === 0) return;

  const sides = new Map<string, "start" | "end">();

  for (const pin of pins) {
    if (!sides.has(pin.id)) sides.set(pin.id, pin.side);
  }

  const start: string[] = [];
  const middle: string[] = [];
  const end: string[] = [];

  for (const id of ids) {
    const side = sides.get(id);

    if (side === "start") start.push(id);
    else if (side === "end") end.push(id);
    else middle.push(id);
  }

  ids.splice(0, ids.length, ...start, ...middle, ...end);
}
