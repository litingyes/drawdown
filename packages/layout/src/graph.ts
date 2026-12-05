import { type Id, type TypeRef } from "@drawdown/core";
import { type Direction, type ViewProjection } from "@drawdown/view";
import { type LayoutNodeAsset, type NodeAssetPlan } from "./asset.ts";
import { type LayoutStability } from "./stability.ts";

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface LayoutNode {
  readonly id: Id;
  readonly label: string;
  readonly type: TypeRef;
  readonly traits: readonly TypeRef[];
  readonly shape?: string;
  readonly asset?: LayoutNodeAsset;
  readonly parentId?: Id;
  readonly order: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface LayoutEdge {
  readonly id: Id;
  readonly source: Id;
  readonly target: Id;
  readonly label?: string;
  readonly directed: boolean;
  readonly bidirectional: boolean;
  readonly points: readonly Point[];
  readonly labelPoint?: Point;
  readonly order: number;
}

export interface LayoutGroup {
  readonly id: Id;
  readonly label: string;
  readonly parentId?: Id;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly order: number;
}

export interface LayoutResult {
  readonly direction: Direction;
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly LayoutNode[];
  readonly edges: readonly LayoutEdge[];
  readonly groups: readonly LayoutGroup[];
}

export interface LayoutIntent {
  readonly direction: Direction;
  readonly fontSize: number;
  readonly nodeGap: number;
  readonly layerGap: number;
  readonly padding: number;
  readonly groupPadding: number;
  readonly groupTitleHeight: number;
  readonly minNodeWidth: number;
  readonly nodeHeight: number;
  readonly iconSize: number;
  readonly iconPadding: number;
  readonly iconLabelGap: number;
  readonly imageWidth: number;
  readonly imageHeight: number;
  readonly assets: Readonly<Record<Id, NodeAssetPlan>>;
}

export interface LayoutEngine {
  readonly id: string;
  layout(view: ViewProjection, intent: LayoutIntent): LayoutResult;
}

export interface LayoutOptions {
  readonly direction?: Direction;
  readonly fontSize?: number;
  readonly nodeGap?: number;
  readonly layerGap?: number;
  readonly padding?: number;
  readonly groupPadding?: number;
  readonly groupTitleHeight?: number;
  readonly minNodeWidth?: number;
  readonly nodeHeight?: number;
  readonly iconSize?: number;
  readonly iconPadding?: number;
  readonly iconLabelGap?: number;
  readonly imageWidth?: number;
  readonly imageHeight?: number;
  readonly assets?: Readonly<Record<Id, NodeAssetPlan>>;
  /**
   * Opt into stable repositioning of a relayout. This is not a geometry token:
   * it is absent from the geometry key and only decides whether a previous
   * snapshot guides the next layout.
   */
  readonly stability?: LayoutStability;
}

export const DEFAULT_INTENT: Omit<LayoutIntent, "direction"> = {
  fontSize: 13,
  nodeGap: 56,
  layerGap: 120,
  padding: 40,
  groupPadding: 24,
  groupTitleHeight: 26,
  minNodeWidth: 120,
  nodeHeight: 48,
  iconSize: 48,
  iconPadding: 6,
  iconLabelGap: 6,
  imageWidth: 80,
  imageHeight: 80,
  assets: {},
};
