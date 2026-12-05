import { DIAGNOSTIC_CODES } from "@drawdown/core";
import {
  defaultIconRegistry,
  validateImageUrl,
  type IconGlyph,
  type IconResolver,
} from "@drawdown/icons";
import {
  measureText,
  type LayoutEdge,
  type LayoutNode,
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
import { type SceneWarning } from "./warnings.ts";

export type SceneObjectKind =
  | "group"
  | "rect"
  | "ellipse"
  | "cylinder"
  | "diamond"
  | "note"
  | "path"
  | "text"
  | "icon"
  | "image";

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
  readonly glyph?: IconGlyph;
  readonly href?: string;
  readonly preserveAspectRatio?: "xMidYMid meet" | "none";
  readonly color?: string;
  readonly decorative?: boolean;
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
  /** Resolves icon references; the built-in unknown glyph is used otherwise. */
  readonly icons?: IconResolver;
  /** Allow http(s) image URLs; embedded data:image URLs stay allowed. */
  readonly externalImages?: boolean;
  readonly onWarning?: (warning: SceneWarning) => void;
}

export function buildScene(
  layout: LayoutResult,
  theme: Theme,
  options: SceneOptions = {},
) {
  const objects: SceneObject[] = [];
  const icons = options.icons ?? defaultIconRegistry();
  const warned = new Set<string>();

  const warn = (warning: SceneWarning) => {
    const key = `${warning.code}|${warning.elementId ?? ""}|${warning.reference ?? ""}`;

    if (warned.has(key)) return;

    warned.add(key);

    options.onWarning?.(warning);
  };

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

    if (node.asset !== undefined) {
      pushAsset(objects, node, style, theme, icons, options, warn);

      continue;
    }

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

function pushAsset(
  objects: SceneObject[],
  node: LayoutNode,
  style: TypeStyle,
  theme: Theme,
  icons: IconResolver,
  options: SceneOptions,
  warn: (warning: SceneWarning) => void,
) {
  const asset = node.asset;

  if (asset === undefined) return;

  const label = node.label;
  const showLabel = label.length > 0;
  const labelHeight = asset.labelHeight;
  const gap = theme.geometry.iconLabelGap;
  const bottom = asset.position === "bottom";
  const boxX = round(node.x + (node.width - asset.boxWidth) / 2);
  const boxY = bottom ? node.y : round(node.y + labelHeight + gap);
  const labelY = bottom ? round(node.y + asset.boxHeight + gap) : node.y;
  const accessibleLabel = showLabel ? label : node.id;
  let hasFrame = false;

  if (asset.kind === "icon" && asset.form !== "none") {
    hasFrame = true;

    const bounds = {
      x: boxX,
      y: boxY,
      width: asset.boxWidth,
      height: asset.boxHeight,
    };

    const frame = {
      bounds,
      fill: style.fill,
      stroke: style.stroke,
      strokeWidth: style.strokeWidth,
      ...(style.fillOpacity === undefined
        ? {}
        : { fillOpacity: style.fillOpacity }),
      ...(style.dash === undefined ? {} : { dash: style.dash }),
      semanticId: node.id,
      a11y: { role: "img", label: accessibleLabel },
    };

    objects.push(
      asset.form === "circle"
        ? { id: `node:${node.id}`, kind: "ellipse", ...frame }
        : {
            id: `node:${node.id}`,
            kind: "rect",
            ...(asset.form === "rounded" ? { radius: style.radius ?? 5 } : {}),
            ...frame,
          },
    );
  }

  if (asset.kind === "icon") {
    const resolution = icons.resolve(asset.reference);

    let glyph = resolution.status === "ok" ? resolution.glyph : icons.unknown();

    if (resolution.status === "ok") {
      if (resolution.glyph.simplified) {
        warn({
          code: DIAGNOSTIC_CODES.iconSimplified,
          message: `icon \`${asset.reference}\` on \`${node.id}\` was simplified while converting its body`,
          elementId: node.id,
          reference: asset.reference,
        });
      }
    } else {
      glyph = icons.unknown();

      warn({
        code: DIAGNOSTIC_CODES.iconUnknown,
        message: `icon \`${asset.reference}\` on \`${node.id}\` is not rendered: ${resolution.reason}`,
        elementId: node.id,
        reference: asset.reference,
      });
    }

    const glyphBox = hasFrame
      ? {
          x: round(boxX + (asset.boxWidth - asset.glyphSize) / 2),
          y: round(boxY + (asset.boxHeight - asset.glyphSize) / 2),
          width: asset.glyphSize,
          height: asset.glyphSize,
        }
      : { x: boxX, y: boxY, width: asset.boxWidth, height: asset.boxHeight };

    objects.push({
      id: `icon:${node.id}`,
      kind: "icon",
      bounds: glyphBox,
      glyph,
      color: style.textColor,
      decorative: hasFrame,
      semanticId: node.id,
      ...(hasFrame ? {} : { a11y: { role: "img", label: accessibleLabel } }),
    });
  } else {
    const url = validateImageUrl(asset.href, {
      external: options.externalImages ?? true,
    });

    const bounds = {
      x: boxX,
      y: boxY,
      width: asset.boxWidth,
      height: asset.boxHeight,
    };

    if (url.status === "ok") {
      objects.push({
        id: `image:${node.id}`,
        kind: "image",
        bounds,
        href: url.href,
        preserveAspectRatio: asset.fit === "contain" ? "xMidYMid meet" : "none",
        semanticId: node.id,
        a11y: { role: "img", label: accessibleLabel },
      });
    } else {
      warn({
        code: DIAGNOSTIC_CODES.imageInvalid,
        message: `image on \`${node.id}\` is not rendered: ${url.reason}`,
        elementId: node.id,
      });

      objects.push({
        id: `image-placeholder:${node.id}`,
        kind: "rect",
        bounds,
        fill: "none",
        stroke: style.stroke,
        strokeWidth: style.strokeWidth,
        dash: [4, 3],
        semanticId: node.id,
        a11y: { role: "img", label: accessibleLabel },
      });
    }
  }

  if (!showLabel) return;

  objects.push({
    id: `label:${node.id}`,
    kind: "text",
    bounds: {
      x: node.x,
      y: labelY,
      width: node.width,
      height: labelHeight,
    },
    text: label,
    textColor: style.textColor,
    fontSize: theme.geometry.fontSize,
    fontWeight: 500,
    textAnchor: "middle",
    semanticId: node.id,
  });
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
