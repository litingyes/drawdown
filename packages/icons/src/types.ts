/** One Iconify icon: an SVG body in its own view box. */
export interface IconifyIcon {
  readonly body: string;
  readonly left?: number;
  readonly top?: number;
  readonly width?: number;
  readonly height?: number;
  readonly rotate?: number;
  readonly hFlip?: boolean;
  readonly vFlip?: boolean;
}

/** An alias of another icon in the pack, with optional transformations. */
export interface IconifyAlias extends Omit<IconifyIcon, "body"> {
  readonly parent: string;
}

/** The part of an Iconify JSON icon set this package reads. */
export interface IconifyJSON {
  readonly prefix: string;
  readonly icons: Readonly<Record<string, IconifyIcon>>;
  readonly aliases?: Readonly<Record<string, IconifyAlias>>;
  readonly left?: number;
  readonly top?: number;
  readonly width?: number;
  readonly height?: number;
  readonly lastModified?: number;
  readonly not_found?: readonly string[];
}

/** A registered icon pack. `name` overrides the pack's own `prefix`. */
export interface IconPack {
  readonly name: string;
  readonly icons: IconifyJSON;
}

/** The background shape of an icon node. */
export type IconForm = "none" | "square" | "circle" | "rounded";

/** Where an asset node's label sits relative to the icon or image. */
export type IconPosition = "top" | "bottom";

/** How an image fills its box. */
export type ImageFit = "contain" | "stretch";

/** An attribute value an icon body may keep after conversion. */
export type GlyphAttribute = string | number;

/** A sanitized SVG node. Only the elements the converter allows appear here. */
export interface GlyphElement {
  readonly tag:
    | "g"
    | "path"
    | "rect"
    | "circle"
    | "ellipse"
    | "line"
    | "polyline"
    | "polygon"
    | "text"
    | "tspan";
  readonly attrs: Readonly<Record<string, GlyphAttribute>>;
  readonly children?: readonly (GlyphElement | string)[];
}

/** A glyph ready to place: draw `nodes` in an SVG box of `viewBox`. */
export interface IconGlyph {
  readonly viewBox: readonly [number, number, number, number];
  readonly nodes: readonly GlyphElement[];
  /** The converter dropped or simplified drawing content. */
  readonly simplified: boolean;
}

/** The result of resolving one icon reference. */
export type IconResolution =
  | { readonly status: "ok"; readonly glyph: IconGlyph }
  | { readonly status: "missing"; readonly reason: string };

/** What the renderer needs to draw an icon. */
export interface IconResolver {
  resolve(reference: string): IconResolution;
  unknown(): IconGlyph;
}

/** A parsed icon pack, or why it is not one. */
export type IconPackResult =
  | { readonly status: "ok"; readonly pack: IconPack }
  | { readonly status: "invalid"; readonly reason: string };
