import { type TypeRef } from "@drawdown/core";

export interface TypeStyle {
  readonly shape?: string;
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
