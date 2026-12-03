import {
  DEFAULT_MODEL_ID,
  type Id,
  type SemanticDocument,
  type TypeRef,
} from "@drawdown/core";
import {
  type ProjectedEdge,
  type ProjectedGroup,
  type ProjectedNode,
  type ProjectOptions,
  type ViewProjection,
} from "./model.ts";

export interface ProjectionUpdate {
  readonly view: ViewProjection;
  readonly reused: number;
  readonly rebuilt: number;
  readonly removed: number;
}

/**
 * Project the semantic model into the elements a view shows.
 *
 * V1 shows the whole model: no filtering, no view-level grouping. Containment
 * is projected as groups; everything else is a node or an edge.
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

  const elements = Object.values(model.elements);
  const containerIds = new Set<Id>();

  for (const element of elements) {
    if (options.registry.capabilitiesOf(element.type).has("container")) {
      containerIds.add(element.id);
    }
  }

  const membersByGroup = new Map<Id, Id[]>();

  for (const element of elements) {
    const parentId = element.parent?.elementId;

    if (parentId === undefined || !containerIds.has(parentId)) continue;

    const members = membersByGroup.get(parentId);

    if (members) members.push(element.id);
    else membersByGroup.set(parentId, [element.id]);
  }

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
  let reused = 0;
  let rebuilt = 0;
  let matchedNodes = 0;
  let matchedGroups = 0;

  elements.forEach((element, order) => {
    const label = element.name ?? element.id;
    const parentId = element.parent?.elementId;

    if (containerIds.has(element.id)) {
      const group: ProjectedGroup = {
        id: element.id,
        label,
        memberIds: membersByGroup.get(element.id) ?? [],
        ...(parentId === undefined ? {} : { parentId }),
        order,
      };

      const cached = previousGroups.get(element.id);

      if (cached !== undefined) {
        matchedGroups += 1;

        if (sameGroup(cached, group)) {
          groups.push(cached);

          reused += 1;

          return;
        }
      }

      groups.push(group);

      rebuilt += 1;

      return;
    }

    const shape = options.registry.shapeOf(element.type);

    const node: ProjectedNode = {
      id: element.id,
      type: element.type,
      label,
      traits: element.traits,
      ...(shape === undefined ? {} : { shape }),
      ...(parentId === undefined ? {} : { parentId }),
      order,
    };

    const cached = previousNodes.get(element.id);

    if (cached !== undefined) {
      matchedNodes += 1;

      if (sameNode(cached, node)) {
        nodes.push(cached);

        reused += 1;

        return;
      }
    }

    nodes.push(node);

    rebuilt += 1;
  });

  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges: ProjectedEdge[] = [];
  let matchedEdges = 0;

  Object.values(model.relationships).forEach((relationship, order) => {
    const ends = relationship.ends;

    if (ends.length !== 2) return;

    const first = ends[0]!;
    const second = ends[1]!;
    const source = first.ref.elementId;
    const target = second.ref.elementId;

    if (!nodeIds.has(source) || !nodeIds.has(target)) return;

    const undirected = relationship.type === "graph:undirected-edge";
    const bidirectional = relationship.type === "graph:bidirectional-edge";

    const edge: ProjectedEdge = {
      id: relationship.id,
      type: relationship.type,
      ...(relationship.name === undefined ? {} : { label: relationship.name }),
      source,
      target,
      directed: !undirected,
      bidirectional,
      order,
    };

    const cached = previousEdges.get(relationship.id);

    if (cached !== undefined) {
      matchedEdges += 1;

      if (sameEdge(cached, edge)) {
        edges.push(cached);

        reused += 1;

        return;
      }
    }

    edges.push(edge);

    rebuilt += 1;
  });

  const matched = matchedNodes + matchedGroups + matchedEdges;

  return {
    view: {
      id: options.id ?? "view-1",
      name: options.name ?? "View",
      direction: options.direction ?? "down",
      nodes,
      edges,
      groups,
    } satisfies ViewProjection,
    reused,
    rebuilt,
    removed: countItems(previous) - matched,
  } satisfies ProjectionUpdate;
}

function emptyView(options: ProjectOptions) {
  return {
    id: options.id ?? "view-1",
    name: options.name ?? "View",
    direction: options.direction ?? "down",
    nodes: [],
    edges: [],
    groups: [],
  } satisfies ViewProjection;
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

function sameStrings(first: readonly TypeRef[], second: readonly TypeRef[]) {
  if (first.length !== second.length) return false;

  return first.every((value, index) => value === second[index]);
}
