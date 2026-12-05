import { type Id } from "@drawdown/core";
import { type ViewConstraints, type ViewProjection } from "@drawdown/view";

export interface ScopeEdge {
  readonly source: Id;
  readonly target: Id;
  readonly directed: boolean;
  readonly bidirectional: boolean;
}

/**
 * The interior of one containment group, or the root scope when `id` is null.
 * Children are direct blocks in document order; edges are already collapsed to
 * the direct children that contain their real endpoints.
 */
export interface LayoutScope {
  readonly id: Id | null;
  readonly children: readonly Id[];
  readonly edges: readonly ScopeEdge[];
  readonly constraints?: ViewConstraints;
}

export interface ScopeTree {
  readonly root: LayoutScope;
  readonly scopes: ReadonlyMap<Id, LayoutScope>;
  /** Containment group ids; these are the blocks laid out from the inside out. */
  readonly isGroup: ReadonlySet<Id>;
  readonly depthOf: ReadonlyMap<Id, number>;
}

/**
 * Turn a flat View projection into containment scopes.
 *
 * Semantic containment is the only source of scopes: a node whose `parentId`
 * is a view-level group stays a root block, because view groups are flat
 * overlays (L-018). Direct children come from each containment group's
 * projected `memberIds`, which the View already filtered.
 *
 * Edges collapse to the lowest scope that separates their endpoints, so a
 * container participates in its parent's layering as one block while routing
 * still happens between the real node rectangles.
 */
export function buildScopeTree(view: ViewProjection) {
  const nodeOrder = new Map<Id, number>(
    view.nodes.map((node) => [node.id, node.order]),
  );

  const groupOrder = new Map<Id, number>(
    view.groups.map((group) => [group.id, group.order]),
  );

  const containment = new Set<Id>(
    view.groups
      .filter((group) => group.kind === "containment")
      .map((group) => group.id),
  );

  const parentOf = new Map<Id, Id>();

  for (const group of view.groups) {
    if (group.kind !== "containment") continue;

    for (const memberId of group.memberIds) {
      if (parentOf.has(memberId)) continue;

      if (!nodeOrder.has(memberId) && !containment.has(memberId)) continue;

      parentOf.set(memberId, group.id);
    }
  }

  const orderOf = (id: Id) => nodeOrder.get(id) ?? groupOrder.get(id) ?? 0;

  const childrenOf = new Map<Id | null, Id[]>();

  const claim = (id: Id) => {
    const parent = parentOf.get(id) ?? null;
    const list = childrenOf.get(parent);

    if (list) list.push(id);
    else childrenOf.set(parent, [id]);
  };

  for (const node of view.nodes) claim(node.id);

  for (const group of view.groups) {
    if (containment.has(group.id)) claim(group.id);
  }

  for (const list of childrenOf.values()) {
    list.sort((first, second) => orderOf(first) - orderOf(second));
  }

  const scopeEdges = new Map<Id | null, ScopeEdge[]>();

  const addEdge = (scope: Id | null, edge: ScopeEdge) => {
    const list = scopeEdges.get(scope);

    if (list) list.push(edge);
    else scopeEdges.set(scope, [edge]);
  };

  const chainOf = (nodeId: Id) => {
    const chain: Id[] = [];
    const seen = new Set<Id>();
    let current = parentOf.get(nodeId);

    while (current !== undefined && !seen.has(current)) {
      seen.add(current);

      chain.push(current);

      current = parentOf.get(current);
    }

    chain.reverse();

    return chain;
  };

  for (const edge of view.edges) {
    const sourceChain = chainOf(edge.source);
    const targetChain = chainOf(edge.target);
    let shared = 0;

    while (
      shared < sourceChain.length &&
      shared < targetChain.length &&
      sourceChain[shared] === targetChain[shared]
    ) {
      shared += 1;
    }

    const scope = shared === 0 ? null : sourceChain[shared - 1]!;

    const source =
      shared < sourceChain.length ? sourceChain[shared]! : edge.source;

    const target =
      shared < targetChain.length ? targetChain[shared]! : edge.target;

    addEdge(scope, {
      source,
      target,
      directed: edge.directed,
      bidirectional: edge.bidirectional,
    });
  }

  const depthOf = new Map<Id, number>();

  const depthOfGroup = (id: Id) => {
    const cached = depthOf.get(id);

    if (cached !== undefined) return cached;

    const seen = new Set<Id>();
    let depth = 0;
    let current = parentOf.get(id);

    while (current !== undefined && !seen.has(current)) {
      seen.add(current);

      depth += 1;

      current = parentOf.get(current);
    }

    depthOf.set(id, depth);

    return depth;
  };

  const scopes = new Map<Id, LayoutScope>();

  for (const id of containment) {
    const children = childrenOf.get(id) ?? [];

    const constraints =
      view.constraints === undefined
        ? undefined
        : scopeConstraints(view.constraints, children);

    depthOfGroup(id);

    scopes.set(id, {
      id,
      children,
      edges: scopeEdges.get(id) ?? [],
      ...(constraints === undefined ? {} : { constraints }),
    });
  }

  const rootChildren = childrenOf.get(null) ?? [];

  const rootConstraints =
    view.constraints === undefined
      ? undefined
      : scopeConstraints(view.constraints, rootChildren);

  const root: LayoutScope = {
    id: null,
    children: rootChildren,
    edges: scopeEdges.get(null) ?? [],
    ...(rootConstraints === undefined ? {} : { constraints: rootConstraints }),
  };

  for (const group of view.groups) {
    if (group.kind === "view") depthOf.set(group.id, 0);
  }

  return {
    root,
    scopes,
    isGroup: containment,
    depthOf,
  } satisfies ScopeTree;
}

/**
 * Keep only the constraint items whose targets are direct blocks of one scope.
 * Cross-scope items are ignored: a container interior cannot be merged with a
 * sibling's interior without breaking containment.
 */
export function scopeConstraints(
  constraints: ViewConstraints,
  blocks: readonly Id[],
) {
  const available = new Set(blocks);

  const align = constraints.align.filter((group) =>
    group.every((id) => available.has(id)),
  );

  const order = constraints.order.filter(
    ([first, second]) => available.has(first) && available.has(second),
  );

  const pin = constraints.pin.filter((item) => available.has(item.id));

  if (align.length === 0 && order.length === 0 && pin.length === 0) {
    return undefined;
  }

  return { align, order, pin } satisfies ViewConstraints;
}
