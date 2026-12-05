import { type Id } from "@drawdown/core";
import { type LayoutNodeAsset, type NodeAssetPlan } from "./asset.ts";
import { DEFAULT_INTENT, type LayoutIntent, type Size } from "./graph.ts";
import { round } from "./geometry.ts";

const WIDE_CHARACTER =
  /[\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua000-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/u;

export const FONT_SIZE = DEFAULT_INTENT.fontSize;

/** Approximate advance width without a font engine; CJK counts as full width. */
export function measureText(text: string, fontSize = FONT_SIZE) {
  let width = 0;

  for (const character of text) {
    width += WIDE_CHARACTER.test(character) ? fontSize : fontSize * 0.58;
  }

  return width;
}

export function nodeSize(
  label: string,
  fontSize = DEFAULT_INTENT.fontSize,
  minNodeWidth = DEFAULT_INTENT.minNodeWidth,
  nodeHeight = DEFAULT_INTENT.nodeHeight,
) {
  const width = Math.max(
    minNodeWidth,
    Math.round(measureText(label, fontSize) + 36),
  );

  return { width, height: nodeHeight };
}

type NodeMeasureIntent = Pick<
  LayoutIntent,
  "fontSize" | "minNodeWidth" | "nodeHeight"
>;

/** The label band height of an asset node, derived from the font size. */
export function assetLabelHeight(fontSize: number) {
  return Math.max(Math.round(fontSize * 1.5), 18);
}

function positive(value: number | undefined, fallback: number) {
  return value !== undefined && Number.isFinite(value) && value > 0
    ? round(value)
    : fallback;
}

/**
 * Resolve one asset plan into its drawn box. The result is the geometry the
 * Scene draws from, so Layout and Scene cannot disagree about the frame.
 */
export function layoutNodeAsset(
  plan: NodeAssetPlan,
  intent: NodeMeasureIntent & {
    readonly iconPadding: number;
    readonly imageWidth: number;
    readonly imageHeight: number;
    readonly iconSize: number;
  },
): LayoutNodeAsset {
  if (plan.kind === "icon") {
    const glyphSize = positive(plan.iconSize, intent.iconSize);

    const frame =
      plan.form === "none"
        ? glyphSize
        : round(
            plan.form === "circle"
              ? glyphSize * Math.SQRT2 + intent.iconPadding * 2
              : glyphSize + intent.iconPadding * 2,
          );

    return {
      kind: "icon",
      reference: plan.reference,
      form: plan.form,
      position: plan.position,
      boxWidth: frame,
      boxHeight: frame,
      glyphSize,
      labelHeight: assetLabelHeight(intent.fontSize),
    };
  }

  const width = positive(plan.width, intent.imageWidth);
  const height = positive(plan.height, intent.imageHeight);

  return {
    kind: "image",
    href: plan.href,
    position: plan.position,
    fit: plan.fit,
    boxWidth: width,
    boxHeight: height,
    labelHeight: assetLabelHeight(intent.fontSize),
  };
}

export function nodeSizes(
  nodes: readonly { readonly id: Id; readonly label: string }[],
  intent: NodeMeasureIntent & {
    readonly iconPadding: number;
    readonly iconLabelGap: number;
    readonly imageWidth: number;
    readonly imageHeight: number;
    readonly iconSize: number;
    readonly assets: Readonly<Record<Id, NodeAssetPlan>>;
  },
) {
  const sizes = new Map<Id, Size>();

  for (const node of nodes) {
    const plan = intent.assets[node.id];

    if (plan === undefined) {
      sizes.set(
        node.id,
        nodeSize(
          node.label,
          intent.fontSize,
          intent.minNodeWidth,
          intent.nodeHeight,
        ),
      );

      continue;
    }

    const asset = layoutNodeAsset(plan, intent);
    const showLabel = node.label.length > 0;

    const width = showLabel
      ? Math.max(
          asset.boxWidth,
          Math.round(measureText(node.label, intent.fontSize) + 8),
        )
      : asset.boxWidth;

    const height = showLabel
      ? asset.boxHeight + intent.iconLabelGap + asset.labelHeight
      : asset.boxHeight;

    sizes.set(node.id, { width: round(width), height: round(height) });
  }

  return sizes;
}

export function labelSize(text: string) {
  return {
    width: Math.round(measureText(text, 12) + 16),
    height: 22,
  };
}
