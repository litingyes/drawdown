import {
  type IconForm,
  type IconPosition,
  type ImageFit,
} from "@drawdown/icons";

/** An icon node's layout input: the reference and its presentation. */
export interface NodeIconAssetPlan {
  readonly kind: "icon";
  readonly reference: string;
  readonly form: IconForm;
  readonly position: IconPosition;
  readonly iconSize: number;
}

/** An image node's layout input. */
export interface NodeImageAssetPlan {
  readonly kind: "image";
  readonly href: string;
  readonly position: IconPosition;
  readonly width: number;
  readonly height: number;
  readonly fit: ImageFit;
}

export type NodeAssetPlan = NodeIconAssetPlan | NodeImageAssetPlan;

/** A node asset after sizing, ready for the Scene. */
export interface LayoutIconAsset {
  readonly kind: "icon";
  readonly reference: string;
  readonly form: IconForm;
  readonly position: IconPosition;
  readonly boxWidth: number;
  readonly boxHeight: number;
  readonly glyphSize: number;
  readonly labelHeight: number;
}

export interface LayoutImageAsset {
  readonly kind: "image";
  readonly href: string;
  readonly position: IconPosition;
  readonly fit: ImageFit;
  readonly boxWidth: number;
  readonly boxHeight: number;
  readonly labelHeight: number;
}

export type LayoutNodeAsset = LayoutIconAsset | LayoutImageAsset;
