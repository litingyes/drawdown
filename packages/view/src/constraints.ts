import { type Id } from "@drawdown/core";

export type PinSide = "start" | "end";

export interface ViewPin {
  readonly id: Id;
  readonly side: PinSide;
}

/**
 * L2 layout intent for one view, already resolved to ids and filtered to the
 * nodes the view shows. It never enters the IR; the layout engine reads it
 * from the projection and the geometry key fingerprints it.
 */
export interface ViewConstraints {
  readonly align: readonly (readonly Id[])[];
  readonly order: readonly (readonly [Id, Id])[];
  readonly pin: readonly ViewPin[];
}

export function filterViewConstraints(
  constraints: ViewConstraints | undefined,
  visible: ReadonlySet<Id>,
) {
  if (constraints === undefined) return undefined;

  const align: Id[][] = [];
  const claimed = new Set<Id>();

  for (const group of constraints.align) {
    const members: Id[] = [];
    const seen = new Set<Id>();

    for (const id of group) {
      if (!visible.has(id) || seen.has(id)) continue;

      seen.add(id);

      members.push(id);
    }

    if (members.length < 2) continue;

    const fresh = members.filter((id) => !claimed.has(id));

    if (fresh.length < 2) continue;

    for (const id of fresh) claimed.add(id);

    align.push(fresh);
  }

  const order: [Id, Id][] = [];
  const pairs = new Set<string>();

  for (const [first, second] of constraints.order) {
    if (!visible.has(first) || !visible.has(second) || first === second) {
      continue;
    }

    const forward = `${first}\u0000${second}`;
    const backward = `${second}\u0000${first}`;

    if (pairs.has(forward) || pairs.has(backward)) continue;

    pairs.add(forward);

    order.push([first, second]);
  }

  const pin: ViewPin[] = [];
  const pinned = new Set<Id>();

  for (const item of constraints.pin) {
    if (!visible.has(item.id) || pinned.has(item.id)) continue;

    if (item.side !== "start" && item.side !== "end") continue;

    pinned.add(item.id);

    pin.push({ id: item.id, side: item.side });
  }

  if (align.length === 0 && order.length === 0 && pin.length === 0) {
    return undefined;
  }

  return { align, order, pin };
}
