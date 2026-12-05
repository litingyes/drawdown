import { type Id, type TypeRef } from "@drawdown/core";
import { type ViewConstraints } from "./constraints.ts";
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

/**
 * How a projected group participates in layout.
 *
 * - `containment` groups are semantic containers: their interior is laid out
 *   first and the group becomes one block in its parent.
 * - `view` groups are flat view-level overlays: their frame is derived from
 *   their members after layout and may span layers.
 */
export type GroupKind = "containment" | "view";

export interface ProjectedGroup {
  readonly kind: GroupKind;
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
  readonly constraints?: ViewConstraints;
}
