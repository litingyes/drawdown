import { type SourceSpan, type TypeRef, type Value } from "@drawdown/core";
import { type ThemeGeometry } from "./model.ts";

export interface TypeStyleSpec {
  readonly shape?: string;
  readonly fill?: string;
  readonly stroke?: string;
  readonly textColor?: string;
  readonly strokeWidth?: number;
  readonly radius?: number;
  readonly dash?: readonly number[];
  readonly fillOpacity?: number;
}

export interface TraitAccentSpec {
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly dash?: readonly number[];
}

export interface EdgeStyleSpec {
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly dash?: readonly number[];
  readonly labelColor?: string;
  readonly labelBackground?: string;
}

export interface GroupStyleSpec {
  readonly fill?: string;
  readonly fillOpacity?: number;
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly titleColor?: string;
}

export interface ThemeSpec {
  readonly id: string;
  readonly name: string;
  readonly base: string;
  readonly background?: string;
  readonly fontFamily?: string;
  readonly geometry?: Partial<ThemeGeometry>;
  readonly types: Readonly<Record<TypeRef, TypeStyleSpec>>;
  readonly traits: Readonly<Record<TypeRef, TraitAccentSpec>>;
  readonly edge?: EdgeStyleSpec;
  readonly group?: GroupStyleSpec;
}

export interface ThemePropertyInput {
  readonly key: string;
  readonly value: Value;
  readonly span: SourceSpan;
}

export interface ThemeSource {
  readonly name: string;
  readonly properties: readonly ThemePropertyInput[];
  readonly span: SourceSpan;
}
