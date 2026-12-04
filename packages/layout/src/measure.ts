import { type Id } from "@drawdown/core";
import { DEFAULT_INTENT, type LayoutIntent, type Size } from "./graph.ts";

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

export function nodeSizes(
  nodes: readonly { readonly id: Id; readonly label: string }[],
  intent: NodeMeasureIntent,
) {
  const sizes = new Map<Id, Size>();

  for (const node of nodes) {
    sizes.set(
      node.id,
      nodeSize(
        node.label,
        intent.fontSize,
        intent.minNodeWidth,
        intent.nodeHeight,
      ),
    );
  }

  return sizes;
}

export function labelSize(text: string) {
  return {
    width: Math.round(measureText(text, 12) + 16),
    height: 22,
  };
}
