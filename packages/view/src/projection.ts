import {
  DEFAULT_MODEL_ID,
  type Id,
  type SemanticDocument,
  type TypeRef,
} from "@drawdown/core";
import { type CapabilityRegistry } from "@drawdown/schema";

export type Direction = "right" | "left" | "up" | "down";

export const DIRECTIONS: readonly Direction[] = ["right", "left", "up", "down"];

export function isDirection(value: unknown): value is Direction {
  return (
    value === "right" || value === "left" || value === "up" || value === "down"
  );
}

export interface ProjectedNode {
  readonly id: Id;
  readonly type: TypeRef;
  readonly label: string;
  readonly traits: readonly TypeRef[];
  readonly shape?: string;
  readonly parentId?: Id;
  readonly order: number;
}

export interface ProjectedEdge {
  readonly id: Id;
  readonly type: TypeRef;
  readonly label?: string;
  readonly source: Id;
  readonly target: Id;
  readonly directed: boolean;
  readonly bidirectional: boolean;
  readonly order: number;
}

export interface ProjectedGroup {
  readonly id: Id;
  readonly label: string;
  readonly memberIds: readonly Id[];
  readonly parentId?: Id;
  readonly order: number;
}

export interface ViewProjection {
  readonly id: string;
  readonly name: string;
  readonly direction: Direction;
  readonly nodes: readonly ProjectedNode[];
  readonly edges: readonly ProjectedEdge[];
  readonly groups: readonly ProjectedGroup[];
}

export interface ProjectOptions {
  readonly registry: CapabilityRegistry;
  readonly id?: string;
  readonly name?: string;
  readonly direction?: Direction;
}

/**
 * Project the semantic model into the elements a view shows.
 *
 * V1 shows the whole model: no filtering, no view-level grouping. Containment
 * is projected as groups; everything else is a node or an edge.
 */
export function project(document: SemanticDocument, options: ProjectOptions) {
  const model =
    document.models[DEFAULT_MODEL_ID] ?? Object.values(document.models)[0];

  if (!model) {
    return {
      id: options.id ?? "view-1",
      name: options.name ?? "View",
      direction: options.direction ?? "down",
      nodes: [],
      edges: [],
      groups: [],
    };
  }

  const elements = Object.values(model.elements);
  const containerIds = new Set<Id>();

  for (const element of elements) {
    if (options.registry.capabilitiesOf(element.type).has("container")) {
      containerIds.add(element.id);
    }
  }

  const nodes: ProjectedNode[] = [];
  const groups: ProjectedGroup[] = [];
  const groupIndex = new Map<Id, number>();

  elements.forEach((element, order) => {
    const label = element.name ?? element.id;
    const shape = options.registry.shapeOf(element.type);
    const parentId = element.parent?.elementId;

    if (containerIds.has(element.id)) {
      const group: ProjectedGroup = {
        id: element.id,
        label,
        memberIds: [],
        ...(parentId === undefined ? {} : { parentId }),
        order,
      };

      groupIndex.set(element.id, groups.length);

      groups.push(group);

      return;
    }

    nodes.push({
      id: element.id,
      type: element.type,
      label,
      traits: element.traits,
      ...(shape === undefined ? {} : { shape }),
      ...(parentId === undefined ? {} : { parentId }),
      order,
    });
  });

  for (const element of elements) {
    const parentId = element.parent?.elementId;

    if (parentId === undefined) continue;

    const index = groupIndex.get(parentId);

    if (index === undefined) continue;

    const group = groups[index]!;

    groups[index] = {
      ...group,
      memberIds: [...group.memberIds, element.id],
    };
  }

  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges: ProjectedEdge[] = [];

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
    id: options.id ?? "view-1",
    name: options.name ?? "View",
    direction: options.direction ?? "down",
    nodes,
    edges,
    groups,
  };
}
