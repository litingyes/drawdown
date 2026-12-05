import { type IconGlyph, type IconifyJSON } from "./types.ts";
import { convertIconBody } from "./sanitize.ts";

export interface IconData {
  readonly body: string;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** Quarter turns, 0–3. */
  readonly rotate: number;
  readonly hFlip: boolean;
  readonly vFlip: boolean;
}

export interface IconBox {
  readonly viewBox: readonly [number, number, number, number];
  /** One `<g transform>` value for rotation and flips, if any. */
  readonly transform: string | undefined;
}

const DEFAULT_SIZE = 16;
const MAX_CHAIN = 64;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null;
}

function ownValue(record: unknown, name: string) {
  if (!isRecord(record) || !Object.hasOwn(record, name)) return undefined;

  return record[name];
}

function offset(value: unknown) {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function size(value: unknown) {
  const number = offset(value);

  return number !== undefined && number > 0 ? number : undefined;
}

function quarterTurns(value: unknown) {
  return typeof value === "number" && Number.isInteger(value) ? value : 0;
}

function readProps(value: Readonly<Record<string, unknown>>) {
  const result: {
    left?: number;
    top?: number;
    width?: number;
    height?: number;
    rotate?: number;
    hFlip?: boolean;
    vFlip?: boolean;
  } = {};

  for (const key of ["left", "top", "width", "height"] as const) {
    const number = offset(value[key]);

    if (number !== undefined) result[key] = number;
  }

  const rotate = quarterTurns(value["rotate"]);

  if (rotate !== 0) result.rotate = rotate;

  for (const key of ["hFlip", "vFlip"] as const) {
    if (typeof value[key] === "boolean") result[key] = value[key];
  }

  return result;
}

function iconOf(pack: IconifyJSON, name: string) {
  const value = ownValue(pack.icons, name);

  if (!isRecord(value) || typeof value["body"] !== "string") {
    return undefined;
  }

  return { body: value["body"], ...readProps(value) };
}

function aliasOf(pack: IconifyJSON, name: string) {
  const value = ownValue(pack.aliases, name);

  if (!isRecord(value) || typeof value["parent"] !== "string") {
    return undefined;
  }

  return { parent: value["parent"], ...readProps(value) };
}

function chain(pack: IconifyJSON, name: string) {
  const names = [name];

  for (let current = name; iconOf(pack, current) === undefined;) {
    const parent = aliasOf(pack, current)?.parent;

    if (
      parent === undefined ||
      parent === "" ||
      names.includes(parent) ||
      names.length > MAX_CHAIN
    ) {
      return undefined;
    }

    names.push(parent);

    current = parent;
  }

  return names;
}

/** Resolve `name`, aliases followed, with Iconify defaults. */
export function getIconData(pack: IconifyJSON, name: string) {
  const names = chain(pack, name);
  const last = names?.at(-1);

  if (names === undefined || last === undefined) return undefined;

  const icon = iconOf(pack, last);

  if (icon === undefined) return undefined;

  let rotate = 0;
  let hFlip = false;
  let vFlip = false;

  const dims: {
    left?: number;
    top?: number;
    width?: number;
    height?: number;
  } = {};

  for (const item of names) {
    const props = iconOf(pack, item) ?? aliasOf(pack, item);

    if (props === undefined) continue;

    rotate = (rotate + quarterTurns(props.rotate)) % 4;

    hFlip = hFlip !== Boolean(props.hFlip);

    vFlip = vFlip !== Boolean(props.vFlip);

    dims.left ??= offset(props.left);
    dims.top ??= offset(props.top);
    dims.width ??= size(props.width);
    dims.height ??= size(props.height);
  }

  const result: IconData = {
    body: icon.body,
    left: dims.left ?? offset(pack.left) ?? 0,
    top: dims.top ?? offset(pack.top) ?? 0,
    width: dims.width ?? size(pack.width) ?? DEFAULT_SIZE,
    height: dims.height ?? size(pack.height) ?? DEFAULT_SIZE,
    rotate,
    hFlip,
    vFlip,
  };

  return result;
}

/** The view box an icon draws in and its flip/rotate transform. */
export function iconBox(icon: IconData) {
  let { left, top, width, height } = icon;
  let rotation = icon.rotate;
  const transforms: string[] = [];

  if (icon.hFlip && icon.vFlip) {
    rotation += 2;
  } else if (icon.hFlip || icon.vFlip) {
    transforms.push(
      icon.hFlip
        ? `translate(${length(width + left)} ${length(0 - top)})`
        : `translate(${length(0 - left)} ${length(height + top)})`,
      icon.hFlip ? "scale(-1 1)" : "scale(1 -1)",
    );

    left = 0;

    top = 0;
  }

  rotation = ((rotation % 4) + 4) % 4;

  if (rotation === 1) {
    const center = length(height / 2 + top);

    transforms.unshift(`rotate(90 ${center} ${center})`);
  } else if (rotation === 2) {
    transforms.unshift(
      `rotate(180 ${length(width / 2 + left)} ${length(height / 2 + top)})`,
    );
  } else if (rotation === 3) {
    const center = length(width / 2 + left);

    transforms.unshift(`rotate(-90 ${center} ${center})`);
  }

  if (rotation % 2 === 1) {
    [left, top, width, height] = [top, left, height, width];
  }

  const result: IconBox = {
    viewBox: [left, top, width, height],
    transform: transforms.length > 0 ? transforms.join(" ") : undefined,
  };

  return result;
}

function length(value: number) {
  return String(Math.round(value * 1e6) / 1e6 || 0);
}

/** Build the drawable glyph for one icon, or undefined when it does not exist. */
export function buildGlyph(pack: IconifyJSON, name: string) {
  const icon = getIconData(pack, name);

  if (icon === undefined) return undefined;

  const box = iconBox(icon);
  const converted = convertIconBody(icon.body);

  const glyph: IconGlyph = {
    viewBox: box.viewBox,
    simplified: converted.simplified,
    nodes:
      box.transform === undefined || converted.nodes.length === 0
        ? converted.nodes
        : [
            {
              tag: "g",
              attrs: { transform: box.transform },
              children: converted.nodes,
            },
          ],
  };

  return glyph;
}
