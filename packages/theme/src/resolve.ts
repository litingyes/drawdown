import { type TypeRef } from "@drawdown/core";
import { BUILTIN_THEMES, defaultTheme } from "./builtin.ts";
import {
  type EdgeStyle,
  type GroupStyle,
  type Theme,
  type ThemeGeometry,
  type TraitAccent,
  type TypeStyle,
} from "./model.ts";
import { type ThemeSpec } from "./types.ts";

export interface ThemeSelection {
  readonly status: "resolved";
  readonly theme: Theme;
  readonly name: string;
}

export interface UnknownTheme {
  readonly status: "unknown";
  readonly selector: string;
}

export type ThemeSelectionResult = ThemeSelection | UnknownTheme;

/**
 * Resolve a caller option or the document default. The precedence is: an
 * explicit Theme object, an explicit built-in or declared name/id, the first
 * declared theme, and finally the built-in `default`.
 */
export function resolveTheme(
  specs: readonly ThemeSpec[],
  option?: Theme | string,
) {
  if (option === undefined) {
    const first = specs[0];

    if (first === undefined) {
      return {
        status: "resolved",
        theme: defaultTheme,
        name: defaultTheme.id,
      } satisfies ThemeSelectionResult;
    }

    return {
      status: "resolved",
      theme: createTheme(first, specs),
      name: first.name,
    } satisfies ThemeSelectionResult;
  }

  if (typeof option !== "string") {
    return {
      status: "resolved",
      theme: option,
      name: option.id,
    } satisfies ThemeSelectionResult;
  }

  const builtin = BUILTIN_THEMES[option];

  if (builtin !== undefined) {
    return {
      status: "resolved",
      theme: builtin,
      name: option,
    } satisfies ThemeSelectionResult;
  }

  const spec =
    specs.find((entry) => entry.name === option) ??
    specs.find((entry) => entry.id === option);

  if (spec === undefined) {
    return {
      status: "unknown",
      selector: option,
    } satisfies ThemeSelectionResult;
  }

  return {
    status: "resolved",
    theme: createTheme(spec, specs),
    name: spec.name,
  } satisfies ThemeSelectionResult;
}

/** Merge a declared spec over its base chain. Cycles safely stop at `default`. */
export function createTheme(spec: ThemeSpec, specs: readonly ThemeSpec[]) {
  const byName = new Map(specs.map((entry) => [entry.name, entry] as const));

  return build(spec, byName, new Set());
}

type ThemeBuilder = (
  spec: ThemeSpec,
  byName: ReadonlyMap<string, ThemeSpec>,
  visiting: ReadonlySet<string>,
) => Theme;

const build: ThemeBuilder = (spec, byName, visiting) => {
  if (visiting.has(spec.name)) return defaultTheme;

  const next = new Set(visiting);

  next.add(spec.name);

  const base = byName.get(spec.base);

  const parent: Theme =
    base === undefined
      ? (BUILTIN_THEMES[spec.base] ?? defaultTheme)
      : build(base, byName, next);

  return merge(parent, spec);
};

function merge(base: Theme, spec: ThemeSpec) {
  const types: Record<TypeRef, TypeStyle> = { ...base.types };

  for (const [type, style] of Object.entries(spec.types)) {
    types[type] = overlay<TypeStyle>(base.types[type] ?? base.fallback, style);
  }

  const traitAccents: Record<TypeRef, TraitAccent> = {
    ...base.traitAccents,
  };

  for (const [trait, accent] of Object.entries(spec.traits)) {
    traitAccents[trait] = overlay<TraitAccent>(
      base.traitAccents[trait] ?? {},
      accent,
    );
  }

  return {
    id: spec.name,
    fontFamily: spec.fontFamily ?? base.fontFamily,
    background: spec.background ?? base.background,
    geometry: overlay<ThemeGeometry>(base.geometry, spec.geometry ?? {}),
    types,
    fallback: base.fallback,
    edge: overlay<EdgeStyle>(base.edge, spec.edge ?? {}),
    group: overlay<GroupStyle>(base.group, spec.group ?? {}),
    traitAccents,
  };
}

function overlay<T extends object>(base: T, patch: object) {
  const result = { ...base };

  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;

    Reflect.set(result, key, value);
  }

  return result;
}

/** Resolve the paint for one semantic type, then apply trait accents. */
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
