import { unknownGlyph } from "./builtin.ts";
import { isIconReference, normalizeIconReference } from "./name.ts";
import { buildGlyph } from "./resolve.ts";
import {
  type IconPack,
  type IconPackResult,
  type IconResolution,
  type IconResolver,
  type IconifyAlias,
  type IconifyIcon,
  type IconifyJSON,
} from "./types.ts";

const PACK_NAME = /^[A-Za-z0-9_.-]{1,64}$/;
const PACK_NAME_FORBIDDEN = /[:\s]/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finite(value: unknown) {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function readIcon(value: unknown, where: string) {
  if (!isRecord(value)) return { error: `${where} must be an object` };

  if (typeof value["body"] !== "string") {
    return { error: `${where} must have a string \`body\`` };
  }

  for (const key of ["left", "top", "width", "height", "rotate"] as const) {
    const number = value[key];

    if (number !== undefined && finite(number) === undefined) {
      return { error: `${where}.${key} must be a finite number` };
    }
  }

  for (const key of ["hFlip", "vFlip"] as const) {
    const flip = value[key];

    if (flip !== undefined && typeof flip !== "boolean") {
      return { error: `${where}.${key} must be a boolean` };
    }
  }

  const icon: IconifyIcon = {
    body: value["body"],
    ...numericProps(value),
    ...(typeof value["hFlip"] === "boolean" ? { hFlip: value["hFlip"] } : {}),
    ...(typeof value["vFlip"] === "boolean" ? { vFlip: value["vFlip"] } : {}),
  };

  return { value: icon };
}

function numericProps(value: Readonly<Record<string, unknown>>) {
  const props: {
    left?: number;
    top?: number;
    width?: number;
    height?: number;
    rotate?: number;
  } = {};

  for (const key of ["left", "top", "width", "height", "rotate"] as const) {
    const number = finite(value[key]);

    if (number !== undefined) props[key] = number;
  }

  return props;
}

function readPack(name: string, input: unknown): IconPackResult {
  if (!PACK_NAME.test(name) || PACK_NAME_FORBIDDEN.test(name)) {
    return {
      status: "invalid",
      reason: `icon pack name \`${name}\` must match ${PACK_NAME.source}`,
    };
  }

  if (!isRecord(input)) {
    return { status: "invalid", reason: "the icon pack must be an object" };
  }

  if (input["prefix"] !== undefined && typeof input["prefix"] !== "string") {
    return {
      status: "invalid",
      reason: "the icon pack `prefix` must be a string",
    };
  }

  if (!isRecord(input["icons"])) {
    return {
      status: "invalid",
      reason: "the icon pack must carry an `icons` object",
    };
  }

  const icons: Record<string, IconifyIcon> = {};

  for (const [iconName, icon] of Object.entries(input["icons"])) {
    const read = readIcon(icon, `icons.${iconName}`);

    if (read.error !== undefined) {
      return { status: "invalid", reason: read.error };
    }

    if (read.value !== undefined) icons[iconName] = read.value;
  }

  if (input["aliases"] !== undefined && !isRecord(input["aliases"])) {
    return {
      status: "invalid",
      reason: "the icon pack `aliases` must be an object",
    };
  }

  const aliases: Record<string, IconifyAlias> = {};
  const rawAliases = isRecord(input["aliases"]) ? input["aliases"] : {};

  for (const [aliasName, alias] of Object.entries(rawAliases)) {
    if (!isRecord(alias) || typeof alias["parent"] !== "string") {
      return {
        status: "invalid",
        reason: `aliases.${aliasName} must have a string \`parent\``,
      };
    }

    aliases[aliasName] = {
      parent: alias["parent"],
      ...numericProps(alias),
      ...(typeof alias["hFlip"] === "boolean" ? { hFlip: alias["hFlip"] } : {}),
      ...(typeof alias["vFlip"] === "boolean" ? { vFlip: alias["vFlip"] } : {}),
    };
  }

  const pack: IconifyJSON = {
    prefix: typeof input["prefix"] === "string" ? input["prefix"] : name,
    icons,
    ...(Object.keys(aliases).length === 0 ? {} : { aliases }),
    ...packSize(input, "left"),
    ...packSize(input, "top"),
    ...packSize(input, "width"),
    ...packSize(input, "height"),
  };

  return { status: "ok", pack: { name, icons: pack } };
}

function packSize(
  input: Record<string, unknown>,
  key: "left" | "top" | "width" | "height",
) {
  const value = finite(input[key]);

  return value === undefined ? {} : { [key]: value };
}

/** Validate a pack input and normalize its name. */
export function parseIconPack(name: string, input: unknown): IconPackResult {
  return readPack(name, input);
}

export interface IconRegistry extends IconResolver {
  /** Registered pack names, in registration order. */
  names(): readonly string[];
}

/** Create a frozen resolver over the given packs. A later pack wins on a name. */
export function createIconRegistry(packs: readonly IconPack[]): IconRegistry {
  const byName = new Map<string, IconifyJSON>();

  for (const pack of packs) {
    if (!PACK_NAME.test(pack.name)) continue;

    byName.set(pack.name, pack.icons);
  }

  const cache = new Map<string, IconResolution>();
  const unknown = unknownGlyph();

  return {
    names() {
      return [...byName.keys()];
    },
    resolve(reference: string) {
      if (!isIconReference(reference) || reference === "none") {
        return {
          status: "missing",
          reason:
            reference === "none"
              ? "the icon is disabled"
              : "not a pack:name icon reference",
        };
      }

      const cached = cache.get(reference);

      if (cached !== undefined) return cached;

      const split = normalizeIconReference(reference);

      if (split === undefined) {
        return {
          status: "missing",
          reason: "not a pack:name icon reference",
        };
      }

      const pack = byName.get(split.pack);

      if (pack === undefined) {
        const missing: IconResolution = {
          status: "missing",
          reason: `no icon pack \`${split.pack}\` is registered`,
        };

        cache.set(reference, missing);

        return missing;
      }

      const glyph = buildGlyph(pack, split.name);

      const resolution: IconResolution =
        glyph === undefined
          ? {
              status: "missing",
              reason: `pack \`${split.pack}\` has no icon \`${split.name}\``,
            }
          : { status: "ok", glyph };

      cache.set(reference, resolution);

      return resolution;
    },
    unknown() {
      return unknown;
    },
  };
}

/** A registry with no packs; every icon resolves to the unknown glyph. */
export function defaultIconRegistry() {
  return createIconRegistry([]);
}
