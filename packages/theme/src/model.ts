import { type TypeRef } from "@drawdown/core";

export interface ThemeGeometry {
  readonly fontSize: number;
  readonly labelFontSize: number;
  readonly nodeGap: number;
  readonly layerGap: number;
  readonly padding: number;
  readonly groupPadding: number;
  readonly groupTitleHeight: number;
  readonly minNodeWidth: number;
  readonly nodeHeight: number;
}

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
  readonly background: string;
  readonly geometry: ThemeGeometry;
  readonly types: Readonly<Record<TypeRef, TypeStyle>>;
  readonly fallback: TypeStyle;
  readonly edge: EdgeStyle;
  readonly group: GroupStyle;
  readonly traitAccents: Readonly<Record<TypeRef, TraitAccent>>;
}
