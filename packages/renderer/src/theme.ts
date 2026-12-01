import { type TypeRef } from "@drawdown/core";

export interface TypeStyle {
  readonly shape: string;
  readonly fill: string;
  readonly stroke: string;
  readonly textColor: string;
  readonly strokeWidth: number;
  readonly radius?: number;
  readonly dash?: readonly number[];
  readonly fillOpacity?: number;
}

export interface EdgeStyle {
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly dash?: readonly number[];
  readonly labelColor: string;
  readonly labelBackground: string;
}

export interface GroupStyle {
  readonly fill: string;
  readonly fillOpacity: number;
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly titleColor: string;
}

export interface TraitAccent {
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly dash?: readonly number[];
}

export interface Theme {
  readonly id: string;
  readonly fontFamily: string;
  readonly fontSize: number;
  readonly background: string;
  readonly types: Readonly<Record<TypeRef, TypeStyle>>;
  readonly fallback: TypeStyle;
  readonly edge: EdgeStyle;
  readonly group: GroupStyle;
  readonly traitAccents: Readonly<Record<TypeRef, TraitAccent>>;
}

const FONT_FAMILY =
  '"Inter", "PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", system-ui, sans-serif';

function style(
  shape: string,
  fill: string,
  stroke: string,
  options: Partial<TypeStyle> = {},
) {
  return {
    shape,
    fill,
    stroke,
    textColor: "#0f172a",
    strokeWidth: 1.5,
    ...options,
  };
}

export const defaultTheme: Theme = {
  id: "default",
  fontFamily: FONT_FAMILY,
  fontSize: 13,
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
  fallback: style("rounded-rect", "#ffffff", "#94a3b8"),
  edge: {
    stroke: "#64748b",
    strokeWidth: 1.5,
    labelColor: "#475569",
    labelBackground: "#ffffff",
  },
  group: {
    fill: "#f8fafc",
    fillOpacity: 0.75,
    stroke: "#cbd5e1",
    strokeWidth: 1.5,
    titleColor: "#475569",
  },
  traitAccents: {
    "graph:critical": { stroke: "#dc2626", strokeWidth: 2 },
    "graph:deprecated": { dash: [4, 3] },
    "graph:externally-visible": { stroke: "#0f766e" },
  },
};

export function resolveTypeStyle(
  theme: Theme,
  type: TypeRef,
  traits: readonly TypeRef[],
) {
  const base = theme.types[type] ?? theme.fallback;

  const result: { -readonly [Key in keyof TypeStyle]: TypeStyle[Key] } = {
    ...base,
  };

  for (const trait of traits) {
    const accent = theme.traitAccents[trait];

    if (!accent) continue;

    if (accent.stroke !== undefined) result.stroke = accent.stroke;

    if (accent.strokeWidth !== undefined) {
      result.strokeWidth = accent.strokeWidth;
    }

    if (accent.dash !== undefined) result.dash = accent.dash;
  }

  return result;
}
