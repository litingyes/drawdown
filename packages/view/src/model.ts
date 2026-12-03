import { type Id, type TypeRef } from "@drawdown/core";
import { type CapabilityRegistry } from "@drawdown/schema";
import { type Direction } from "./direction.ts";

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
