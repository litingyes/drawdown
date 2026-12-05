import {
  DEFAULT_MODEL_ID,
  type Element,
  type GraphModel,
  type Id,
  type SemanticDocument,
} from "@drawdown/core";
import { filterViewConstraints } from "./constraints.ts";
import {
  type ProjectedEdge,
  type ProjectedGroup,
  type ProjectedNode,
  type ViewProjection,
} from "./model.ts";
import { type ProjectOptions } from "./options.ts";
import {
  excludedRelationshipIds,
  selectElementIds,
  subtreeIds,
} from "./select.ts";

export interface ProjectionUpdate {
  readonly view: ViewProjection;
  readonly reused: number;
  readonly rebuilt: number;
  readonly removed: number;
}

interface ProjectionPlan {
  readonly nodes: readonly ProjectedNode[];
  readonly groups: readonly ProjectedGroup[];
  readonly edges: readonly ProjectedEdge[];
}

/**
 * Project the semantic model into the elements a view shows.
 *
 * A view may select a subset with `include` / `exclude` and organize the result
 * with view-level `groups`. Without selectors V1 still shows the whole model;
 * without `groups` containment stays the default organization.
 */
export function project(document: SemanticDocument, options: ProjectOptions) {
  return reproject(document, options).view;
}

/**
 * Reuse unchanged projected objects from `previous` and rebuild only the items
 * whose projected fields changed. The result always equals {@link project}.
 */
export function reproject(
  document: SemanticDocument,
  options: ProjectOptions,
  previous?: ViewProjection,
) {
  const model =
    document.models[DEFAULT_MODEL_ID] ?? Object.values(document.models)[0];

  if (!model) {
    return {
      view: emptyView(options),
      reused: 0,
      rebuilt: 0,
      removed: countItems(previous),
    } satisfies ProjectionUpdate;
  }

  const plan = buildPlan(model, options);

  const previousNodes = new Map(
    (previous?.nodes ?? []).map((node) => [node.id, node] as const),
  );

  const previousGroups = new Map(
    (previous?.groups ?? []).map((group) => [group.id, group] as const),
  );

  const previousEdges = new Map(
    (previous?.edges ?? []).map((edge) => [edge.id, edge] as const),
  );

  const nodes: ProjectedNode[] = [];
  const groups: ProjectedGroup[] = [];
  const edges: ProjectedEdge[] = [];
  let reused = 0;
  let rebuilt = 0;
  let matched = 0;

  for (const node of plan.nodes) {
    const cached = previousNodes.get(node.id);

    if (cached !== undefined) {
      matched += 1;

      if (sameNode(cached, node)) {
        nodes.push(cached);

        reused += 1;

        continue;
      }
    }

    nodes.push(node);

    rebuilt += 1;
  }

  for (const group of plan.groups) {
    const cached = previousGroups.get(group.id);

    if (cached !== undefined) {
      matched += 1;

      if (sameGroup(cached, group)) {
        groups.push(cached);

        reused += 1;

        continue;
      }
    }

    groups.push(group);

    rebuilt += 1;
  }

  for (const edge of plan.edges) {
    const cached = previousEdges.get(edge.id);

    if (cached !== undefined) {
      matched += 1;

      if (sameEdge(cached, edge)) {
        edges.push(cached);

        reused += 1;

        continue;
      }
    }

    edges.push(edge);

    rebuilt += 1;
  }

  const constraints = filterViewConstraints(
    options.constraints,
    new Set(nodes.map((node) => node.id)),
  );

  return {
    view: {
      id: options.id ?? "view-1",
      name: options.name ?? "View",
      direction: options.direction ?? "down",
      nodes,
      edges,
      groups,
      ...(constraints === undefined ? {} : { constraints }),
    } satisfies ViewProjection,
    reused,
    rebuilt,
    removed: countItems(previous) - matched,
  } satisfies ProjectionUpdate;
}

function buildPlan(model: GraphModel, options: ProjectOptions) {
  const elements = Object.values(model.elements);
  const relationships = Object.values(model.relationships);

  const elementById = new Map(
    elements.map((element) => [element.id, element] as const),
  );

  const orderById = new Map(
    elements.map((element, index) => [element.id, index] as const),
  );

  const parentById = new Map<Id, Id>();
  const childrenById = new Map<Id, Id[]>();
  const containerIds = new Set<Id>();

  for (const element of elements) {
    if (options.registry.capabilitiesOf(element.type).has("container")) {
      containerIds.add(element.id);
    }

    const parentId = element.parent?.elementId;

    if (parentId === undefined || parentId === element.id) continue;

    parentById.set(element.id, parentId);

    const children = childrenById.get(parentId);

    if (children) children.push(element.id);
    else childrenById.set(parentId, [element.id]);
  }

  const selected = selectElementIds(
    elements,
    parentById,
    childrenById,
    options,
  );

  const visibleNodeIds = new Set<Id>();

  for (const element of elements) {
    if (selected.has(element.id) && !containerIds.has(element.id)) {
      visibleNodeIds.add(element.id);
    }
  }

  const groups =
    options.groups === undefined
      ? containmentGroups(
          elements,
          selected,
          containerIds,
          parentById,
          childrenById,
          orderById,
        )
      : viewGroups(
          elements,
          elementById,
          visibleNodeIds,
          childrenById,
          orderById,
          options,
        );

  const groupOf = new Map<Id, Id>();

  for (const group of groups) {
    for (const memberId of group.memberIds) groupOf.set(memberId, group.id);
  }

  const nodes: ProjectedNode[] = [];

  elements.forEach((element, order) => {
    if (!visibleNodeIds.has(element.id)) return;

    const shape = options.registry.shapeOf(element.type);
    const parent = parentById.get(element.id);

    const parentId =
      options.groups === undefined
        ? parent !== undefined && selected.has(parent)
          ? parent
          : undefined
        : groupOf.get(element.id);

    nodes.push({
      id: element.id,
      type: element.type,
      label: element.name ?? element.id,
      traits: element.traits,
      ...(shape === undefined ? {} : { shape }),
      ...(parentId === undefined ? {} : { parentId }),
      order,
    });
  });

  const excluded = excludedRelationshipIds(
    relationships,
    options.exclude ?? [],
  );

  const edges: ProjectedEdge[] = [];

  relationships.forEach((relationship, order) => {
    if (excluded.has(relationship.id)) return;

    if (relationship.ends.length !== 2) return;

    const first = relationship.ends[0];
    const second = relationship.ends[1];

    if (first === undefined || second === undefined) return;

    const source = first.ref.elementId;
    const target = second.ref.elementId;

    if (!visibleNodeIds.has(source) || !visibleNodeIds.has(target)) return;

    const undirected = relationship.type === "graph:undirected-edge";
    const bidirectional = relationship.type === "graph:bidirectional-edge";

    edges.push({
      id: relationship.id,
      type: relationship.type,
      ...(relationship.name === undefined ? {} : { label: relationship.name }),
      source,
      target,
      directed: !undirected,
      bidirectional,
      order,
    });
  });

  return {
    nodes,
    groups,
    edges,
  } satisfies ProjectionPlan;
}

function containmentGroups(
  elements: readonly Element[],
  selected: ReadonlySet<Id>,
  containerIds: ReadonlySet<Id>,
  parentById: ReadonlyMap<Id, Id>,
  childrenById: ReadonlyMap<Id, Id[]>,
  orderById: ReadonlyMap<Id, number>,
) {
  const groups: ProjectedGroup[] = [];

  for (const element of elements) {
    if (!containerIds.has(element.id) || !selected.has(element.id)) continue;

    const parentId = parentById.get(element.id);
    const memberIds: Id[] = [];

    for (const childId of childrenById.get(element.id) ?? []) {
      if (selected.has(childId)) memberIds.push(childId);
    }

    groups.push({
      kind: "containment",
      id: element.id,
      label: element.name ?? element.id,
      memberIds,
      ...(parentId === undefined || !selected.has(parentId)
        ? {}
        : { parentId }),
      order: orderById.get(element.id) ?? 0,
    });
  }

  return groups;
}

function viewGroups(
  elements: readonly Element[],
  elementById: ReadonlyMap<Id, Element>,
  visibleNodeIds: ReadonlySet<Id>,
  childrenById: ReadonlyMap<Id, Id[]>,
  orderById: ReadonlyMap<Id, number>,
  options: ProjectOptions,
) {
  const groups: ProjectedGroup[] = [];
  const names = new Set<string>();
  const claimed = new Set<Id>();
  const viewName = options.name ?? "View";

  for (const [index, group] of (options.groups ?? []).entries()) {
    if (names.has(group.name)) continue;

    names.add(group.name);

    const members = new Set<Id>();

    for (const memberId of group.members) {
      if (!elementById.has(memberId)) continue;

      for (const id of subtreeIds(memberId, childrenById)) {
        if (!visibleNodeIds.has(id) || claimed.has(id)) continue;

        members.add(id);
      }
    }

    if (members.size === 0) continue;

    const memberIds = elements
      .filter((element) => members.has(element.id))
      .map((element) => element.id);

    for (const memberId of memberIds) claimed.add(memberId);

    groups.push({
      kind: "view",
      id: viewGroupId(viewName, group.name),
      label: group.name,
      memberIds,
      order: index,
    });
  }

  return groups;
}

function viewGroupId(viewName: string, groupName: string) {
  return `~vg:${encodeURIComponent(viewName)}:${encodeURIComponent(groupName)}`;
}

function emptyView(options: ProjectOptions) {
  const view: ViewProjection = {
    id: options.id ?? "view-1",
    name: options.name ?? "View",
    direction: options.direction ?? "down",
    nodes: [],
    edges: [],
    groups: [],
  };

  return view;
}

function countItems(view: ViewProjection | undefined) {
  if (view === undefined) return 0;

  return view.nodes.length + view.groups.length + view.edges.length;
}

function sameNode(first: ProjectedNode, second: ProjectedNode) {
  return (
    first.id === second.id &&
    first.type === second.type &&
    first.label === second.label &&
    first.shape === second.shape &&
    first.parentId === second.parentId &&
    first.order === second.order &&
    sameStrings(first.traits, second.traits)
  );
}

function sameGroup(first: ProjectedGroup, second: ProjectedGroup) {
  return (
    first.kind === second.kind &&
    first.id === second.id &&
    first.label === second.label &&
    first.parentId === second.parentId &&
    first.order === second.order &&
    sameStrings(first.memberIds, second.memberIds)
  );
}

function sameEdge(first: ProjectedEdge, second: ProjectedEdge) {
  return (
    first.id === second.id &&
    first.type === second.type &&
    first.label === second.label &&
    first.source === second.source &&
    first.target === second.target &&
    first.directed === second.directed &&
    first.bidirectional === second.bidirectional &&
    first.order === second.order
  );
}

function sameStrings(first: readonly string[], second: readonly string[]) {
  if (first.length !== second.length) return false;

  return first.every((value, index) => value === second[index]);
}
