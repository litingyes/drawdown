import {
  measureText,
  type LayoutEdge,
  type LayoutResult,
  type Point,
  type Rect,
} from "@drawdown/layout";
import {
  DEFAULT_GEOMETRY,
  resolveTypeStyle,
  type Theme,
  type TypeStyle,
} from "@drawdown/theme";

export type SceneObjectKind =
  | "group"
  | "rect"
  | "ellipse"
  | "cylinder"
  | "diamond"
  | "note"
  | "path"
  | "text";

export interface SceneA11y {
  readonly role: string;
  readonly label: string;
}

export interface SceneObject {
  readonly id: string;
  readonly kind: SceneObjectKind;
  readonly bounds: Rect;
  readonly fill?: string;
  readonly fillOpacity?: number;
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly dash?: readonly number[];
  readonly radius?: number;
  readonly text?: string;
  readonly textColor?: string;
  readonly fontSize?: number;
  readonly fontWeight?: number;
  readonly textAnchor?: "start" | "middle";
  readonly background?: string;
  readonly points?: readonly Point[];
  readonly marker?: "end" | "both" | "none";
  readonly semanticId?: string;
  readonly a11y?: SceneA11y;
}

export interface SceneGraph {
  readonly width: number;
  readonly height: number;
  readonly background: string;
  readonly markerColor: string;
  readonly fontFamily: string;
  readonly title?: string;
  readonly objects: readonly SceneObject[];
}

export interface SceneOptions {
  readonly title?: string;
}

export function buildScene(
  layout: LayoutResult,
  theme: Theme,
  options: SceneOptions = {},
) {
  const objects: SceneObject[] = [];

  for (const group of layout.groups) {
    objects.push({
      id: `group:${group.id}`,
      kind: "group",
      bounds: {
        x: group.x,
        y: group.y,
        width: group.width,
        height: group.height,
      },
      fill: theme.group.fill,
      fillOpacity: theme.group.fillOpacity,
      stroke: theme.group.stroke,
      strokeWidth: theme.group.strokeWidth,
      semanticId: group.id,
      a11y: { role: "group", label: group.label },
    });
  }

  for (const edge of layout.edges) {
    objects.push({
      id: `edge:${edge.id}`,
      kind: "path",
      bounds: boundsOfPoints(edge.points),
      stroke: theme.edge.stroke,
      strokeWidth: theme.edge.strokeWidth,
      ...(theme.edge.dash === undefined ? {} : { dash: theme.edge.dash }),
      points: edge.points,
      marker: markerOf(edge),
      semanticId: edge.id,
      a11y: {
        role: "img",
        label: edge.label ?? `${edge.source} -> ${edge.target}`,
      },
    });
  }

  for (const node of layout.nodes) {
    const style = resolveTypeStyle(theme, node.type, node.traits);

    objects.push(
      shapeOf(node.id, node.label, nodeShape(node, style), style, {
        x: node.x,
        y: node.y,
        width: node.width,
        height: node.height,
      }),
    );

    objects.push({
      id: `label:${node.id}`,
      kind: "text",
      bounds: {
        x: node.x,
        y: node.y,
        width: node.width,
        height: node.height,
      },
      text: node.label,
      textColor: style.textColor,
      fontSize: theme.geometry.fontSize,
      fontWeight: 500,
      textAnchor: "middle",
      semanticId: node.id,
    });
  }

  const labelFontSize = theme.geometry.labelFontSize;
  const labelScale = labelFontSize / DEFAULT_GEOMETRY.labelFontSize;

  for (const edge of layout.edges) {
    if (edge.label === undefined || edge.labelPoint === undefined) continue;

    const width = Math.round(
      measureText(edge.label, labelFontSize) + 12 * labelScale,
    );

    const height = Math.round(20 * labelScale);

    objects.push({
      id: `edge-label:${edge.id}`,
      kind: "text",
      bounds: {
        x: round(edge.labelPoint.x - width / 2),
        y: round(edge.labelPoint.y - height / 2),
        width,
        height,
      },
      text: edge.label,
      textColor: theme.edge.labelColor,
      background: theme.edge.labelBackground,
      fontSize: labelFontSize,
      textAnchor: "middle",
      semanticId: edge.id,
    });
  }

  for (const group of layout.groups) {
    objects.push({
      id: `group-label:${group.id}`,
      kind: "text",
      bounds: {
        x: group.x + 12,
        y: group.y + round(6 * labelScale),
        width: Math.max(24, group.width - 24),
        height: Math.round(20 * labelScale),
      },
      text: group.label,
      textColor: theme.group.titleColor,
      fontSize: labelFontSize,
      fontWeight: 600,
      textAnchor: "start",
      semanticId: group.id,
    });
  }

  return {
    width: layout.width,
    height: layout.height,
    background: theme.background,
    markerColor: theme.edge.stroke,
    fontFamily: theme.fontFamily,
    ...(options.title === undefined ? {} : { title: options.title }),
    objects,
  };
}

function nodeShape(node: { shape?: string }, style: TypeStyle) {
  return style.shape ?? node.shape ?? "rounded-rect";
}

function shapeOf(
  id: string,
  label: string,
  shape: string,
  style: TypeStyle,
  bounds: Rect,
) {
  const base = {
    id: `node:${id}`,
    bounds,
    fill: style.fill,
    stroke: style.stroke,
    strokeWidth: style.strokeWidth,
    ...(style.fillOpacity === undefined
      ? {}
      : { fillOpacity: style.fillOpacity }),
    ...(style.dash === undefined ? {} : { dash: style.dash }),
    ...(style.radius === undefined ? {} : { radius: style.radius }),
    semanticId: id,
    a11y: { role: "img", label },
  };

  switch (shape) {
    case "person":
      return { ...base, kind: "ellipse" } satisfies SceneObject;
    case "cylinder":
      return { ...base, kind: "cylinder" } satisfies SceneObject;
    case "diamond":
      return { ...base, kind: "diamond" } satisfies SceneObject;
    case "note":
      return { ...base, kind: "note" } satisfies SceneObject;
    case "queue":
    case "external":
    case "rounded-rect":
    case "rect":
      return { ...base, kind: "rect" } satisfies SceneObject;
    default:
      return {
        ...base,
        kind: "rect",
        radius: style.radius ?? 10,
      } satisfies SceneObject;
  }
}

function markerOf(edge: LayoutEdge) {
  if (!edge.directed) return "none";

  return edge.bidirectional ? "both" : "end";
}

function boundsOfPoints(points: readonly Point[]) {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };

  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;

  for (const point of points) {
    left = Math.min(left, point.x);

    top = Math.min(top, point.y);

    right = Math.max(right, point.x);

    bottom = Math.max(bottom, point.y);
  }

  return {
    x: round(left),
    y: round(top),
    width: round(right - left),
    height: round(bottom - top),
  };
}

export function round(value: number, digits = 2) {
  const factor = 10 ** digits;

  return Math.round(value * factor) / factor;
}
