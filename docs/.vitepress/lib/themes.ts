import { defaultTheme, type Theme, type TypeStyle } from "@drawdown/renderer";
import { type ThemeKey } from "./types.ts";

function style(
  shape: string,
  fill: string,
  stroke: string,
  options: Partial<TypeStyle> = {},
) {
  return {
    fill,
    shape,
    stroke,
    strokeWidth: 1.5,
    textColor: "#1e3a8a",
    ...options,
  };
}

const BLUEPRINT_FONT = defaultTheme.fontFamily;

export const blueprintTheme: Theme = {
  id: "blueprint",
  background: "#f8fafc",
  edge: {
    labelBackground: "#ffffff",
    labelColor: "#1e40af",
    stroke: "#2563eb",
    strokeWidth: 1.5,
  },
  fallback: style("rounded-rect", "#ffffff", "#2563eb"),
  fontFamily: BLUEPRINT_FONT,
  fontSize: defaultTheme.fontSize,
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
    "graph:application": style("rounded-rect", "#eff6ff", "#2563eb"),
    "graph:database": style("cylinder", "#f0f9ff", "#0284c7", { radius: 12 }),
    "graph:external": style("external", "#f8fafc", "#64748b", {
      dash: [5, 4],
    }),
    "graph:group": style("group", "#eff6ff", "#93c5fd"),
    "graph:node": style("rounded-rect", "#ffffff", "#2563eb"),
    "graph:note": style("note", "#fffbeb", "#d97706"),
    "graph:person": style("person", "#dbeafe", "#1d4ed8"),
    "graph:queue": style("queue", "#f5f3ff", "#7c3aed"),
    "graph:service": style("rounded-rect", "#ffffff", "#3b82f6"),
  },
};

export const THEMES = {
  blueprint: blueprintTheme,
  default: defaultTheme,
} as const;

export function themeByKey(key: ThemeKey | undefined) {
  return THEMES[key ?? "default"];
}
