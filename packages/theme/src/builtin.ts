import {
  type EdgeStyle,
  type GroupStyle,
  type Theme,
  type ThemeGeometry,
  type TypeStyle,
} from "./model.ts";

const FONT_FAMILY =
  '"Inter", "PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", system-ui, sans-serif';

export const DEFAULT_GEOMETRY: ThemeGeometry = {
  fontSize: 13,
  labelFontSize: 12,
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
};

function style(
  shape: string | undefined,
  fill: string,
  stroke: string,
  options: Partial<TypeStyle> = {},
) {
  return {
    ...(shape === undefined ? {} : { shape }),
    fill,
    stroke,
    textColor: "#0f172a",
    strokeWidth: 1.5,
    ...options,
  } satisfies TypeStyle;
}

function blueprintStyle(
  shape: string | undefined,
  fill: string,
  stroke: string,
  options: Partial<TypeStyle> = {},
) {
  return {
    ...(shape === undefined ? {} : { shape }),
    fill,
    stroke,
    strokeWidth: 1.5,
    textColor: "#1e3a8a",
    ...options,
  } satisfies TypeStyle;
}

const DEFAULT_EDGE: EdgeStyle = {
  stroke: "#64748b",
  strokeWidth: 1.5,
  labelColor: "#475569",
  labelBackground: "#ffffff",
};

const DEFAULT_GROUP: GroupStyle = {
  fill: "#f8fafc",
  fillOpacity: 0.75,
  stroke: "#cbd5e1",
  strokeWidth: 1.5,
  titleColor: "#475569",
};

export const defaultTheme: Theme = {
  id: "default",
  fontFamily: FONT_FAMILY,
  geometry: DEFAULT_GEOMETRY,
  background: "#ffffff",
  types: {
    "graph:node": style("rounded-rect", "#ffffff", "#94a3b8"),
    "graph:person": style("person", "#fef3c7", "#d97706"),
    "graph:application": style("rounded-rect", "#dbeafe", "#2563eb"),
    "graph:service": style("rounded-rect", "#eff6ff", "#3b82f6"),
    "graph:database": style("cylinder", "#f0fdf4", "#16a34a", { radius: 12 }),
    "graph:queue": style("queue", "#faf5ff", "#9333ea"),
    "graph:external": style("external", "#f8fafc", "#64748b", { dash: [5, 4] }),
    "graph:note": style("note", "#fffbeb", "#f59e0b", { textColor: "#78350f" }),
    "graph:group": style("group", "#f8fafc", "#cbd5e1"),
  },
  fallback: style(undefined, "#ffffff", "#94a3b8"),
  edge: DEFAULT_EDGE,
  group: DEFAULT_GROUP,
  traitAccents: {
    "graph:critical": { stroke: "#dc2626", strokeWidth: 2 },
    "graph:deprecated": { dash: [4, 3] },
    "graph:externally-visible": { stroke: "#0f766e" },
  },
};

export const blueprintTheme: Theme = {
  id: "blueprint",
  background: "#f8fafc",
  edge: {
    labelBackground: "#ffffff",
    labelColor: "#1e40af",
    stroke: "#2563eb",
    strokeWidth: 1.5,
  },
  fallback: blueprintStyle(undefined, "#ffffff", "#2563eb"),
  fontFamily: FONT_FAMILY,
  geometry: DEFAULT_GEOMETRY,
  group: {
    fill: "#eff6ff",
    fillOpacity: 0.6,
    stroke: "#93c5fd",
    strokeWidth: 1.5,
    titleColor: "#1e3a8a",
  },
  traitAccents: {
    "graph:critical": { stroke: "#dc2626", strokeWidth: 2.5 },
    "graph:deprecated": { dash: [4, 3] },
    "graph:externally-visible": { stroke: "#0f766e" },
  },
  types: {
    "graph:application": blueprintStyle("rounded-rect", "#eff6ff", "#2563eb"),
    "graph:database": blueprintStyle("cylinder", "#f0f9ff", "#0284c7", {
      radius: 12,
    }),
    "graph:external": blueprintStyle("external", "#f8fafc", "#64748b", {
      dash: [5, 4],
    }),
    "graph:group": blueprintStyle("group", "#eff6ff", "#93c5fd"),
    "graph:node": blueprintStyle("rounded-rect", "#ffffff", "#2563eb"),
    "graph:note": blueprintStyle("note", "#fffbeb", "#d97706"),
    "graph:person": blueprintStyle("person", "#dbeafe", "#1d4ed8"),
    "graph:queue": blueprintStyle("queue", "#f5f3ff", "#7c3aed"),
    "graph:service": blueprintStyle("rounded-rect", "#ffffff", "#3b82f6"),
  },
};

export const BUILTIN_THEMES: Readonly<Record<string, Theme>> = {
  blueprint: blueprintTheme,
  default: defaultTheme,
};

export const BUILTIN_THEME_NAMES: readonly string[] = ["default", "blueprint"];
