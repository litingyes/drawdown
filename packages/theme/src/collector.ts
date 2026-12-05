import {
  DIAGNOSTIC_CODES,
  type SourceSpan,
  type TypeRef,
} from "@drawdown/core";
import { canonicalizeTypeRef, type CapabilityRegistry } from "@drawdown/schema";
import { type ThemeGeometry } from "./model.ts";
import {
  type EdgeStyleSpec,
  type GroupStyleSpec,
  type ThemePropertyInput,
  type ThemeSource,
  type TraitAccentSpec,
  type TypeStyleSpec,
} from "./types.ts";
import {
  isValueObject,
  parseEdgeStyle,
  parseGroupStyle,
  parseTraitAccent,
  parseTypeStyle,
  themeInvalid,
  type ThemeReporter,
} from "./values.ts";

export interface ThemeCollectorOptions extends ThemeReporter {
  readonly registry: CapabilityRegistry;
}

export interface DraftTheme {
  readonly id: string;
  readonly name: string;
  base: string;
  readonly background?: string;
  readonly fontFamily?: string;
  readonly geometry?: Partial<ThemeGeometry>;
  readonly types: Record<TypeRef, TypeStyleSpec>;
  readonly traits: Record<TypeRef, TraitAccentSpec>;
  readonly edge?: EdgeStyleSpec;
  readonly group?: GroupStyleSpec;
  readonly span: SourceSpan;
}

export function parseTheme(
  source: ThemeSource,
  id: string,
  options: ThemeCollectorOptions,
) {
  const entries = new Map<string, ThemePropertyInput>();

  for (const entry of source.properties) {
    if (entries.has(entry.key)) {
      themeInvalid(
        options,
        `theme option \`${entry.key}\` is declared more than once`,
        entry.span,
      );
    }

    entries.set(entry.key, entry);
  }

  let base = "default";
  let background: string | undefined;
  let fontFamily: string | undefined;
  let geometry: Partial<ThemeGeometry> | undefined;
  let types: Record<TypeRef, TypeStyleSpec> = {};
  let traits: Record<TypeRef, TraitAccentSpec> = {};
  let edge: EdgeStyleSpec | undefined;
  let group: GroupStyleSpec | undefined;

  for (const [key, entry] of entries) {
    switch (key) {
      case "extends": {
        const value = readTopLevelString(
          entry,
          `theme \`${source.name}\` \`extends\``,
          options,
        );

        if (value !== undefined) base = value;

        break;
      }
      case "background":
        background = readTopLevelString(
          entry,
          `theme \`${source.name}\` background`,
          options,
        );

        break;
      case "fontFamily":
        fontFamily = readTopLevelString(
          entry,
          `theme \`${source.name}\` fontFamily`,
          options,
        );

        break;
      case "geometry":
        geometry = parseGeometry(entry, source.name, options);

        break;
      case "types":
        types = parseTypes(entry, options);

        break;
      case "traits":
        traits = parseTraits(entry, options);

        break;
      case "edge":
        edge = parseEdge(entry, source.name, options);

        break;
      case "group":
        group = parseGroup(entry, source.name, options);

        break;
      case "fontSize":
        themeInvalid(
          options,
          `theme \`${source.name}\` fontSize is a geometry token and must be declared under \`geometry\``,
          entry.span,
        );

        break;
      default:
        themeInvalid(
          options,
          `theme option \`${key}\` is not supported and will be ignored`,
          entry.span,
        );

        break;
    }
  }

  return {
    id,
    name: source.name,
    base,
    ...(background === undefined ? {} : { background }),
    ...(fontFamily === undefined ? {} : { fontFamily }),
    ...(geometry === undefined ? {} : { geometry }),
    types,
    traits,
    ...(edge === undefined ? {} : { edge }),
    ...(group === undefined ? {} : { group }),
    span: source.span,
  };
}

function parseTypes(entry: ThemePropertyInput, options: ThemeCollectorOptions) {
  const result: Record<TypeRef, TypeStyleSpec> = {};

  if (!isValueObject(entry.value)) {
    themeInvalid(options, "theme types must be an object", entry.span);

    return result;
  }

  const seen = new Set<TypeRef>();

  for (const [raw, item] of Object.entries(entry.value)) {
    const canonical = canonicalizeTypeRef(raw);

    if (seen.has(canonical)) {
      themeInvalid(
        options,
        `theme type \`${canonical}\` is declared more than once`,
        entry.span,
      );

      continue;
    }

    seen.add(canonical);

    if (!isValueObject(item)) {
      themeInvalid(
        options,
        `theme type \`${canonical}\` must be an object`,
        entry.span,
      );

      continue;
    }

    if (!options.registry.resolveType(canonical)) {
      options.report(
        options.strict ? "error" : "warning",
        DIAGNOSTIC_CODES.unknownType,
        `unknown type \`${canonical}\``,
        entry.span,
      );
    }

    result[canonical] = parseTypeStyle(
      item,
      `theme type \`${canonical}\``,
      entry.span,
      options,
    );
  }

  return result;
}

function parseTraits(
  entry: ThemePropertyInput,
  options: ThemeCollectorOptions,
) {
  const result: Record<TypeRef, TraitAccentSpec> = {};

  if (!isValueObject(entry.value)) {
    themeInvalid(options, "theme traits must be an object", entry.span);

    return result;
  }

  const seen = new Set<TypeRef>();

  for (const [raw, item] of Object.entries(entry.value)) {
    const canonical = canonicalizeTypeRef(raw);

    if (seen.has(canonical)) {
      themeInvalid(
        options,
        `theme trait \`${canonical}\` is declared more than once`,
        entry.span,
      );

      continue;
    }

    seen.add(canonical);

    if (!isValueObject(item)) {
      themeInvalid(
        options,
        `theme trait \`${canonical}\` must be an object`,
        entry.span,
      );

      continue;
    }

    if (!options.registry.resolveTrait(canonical)) {
      options.report(
        options.strict ? "error" : "warning",
        DIAGNOSTIC_CODES.unknownTrait,
        `unknown trait \`${canonical}\``,
        entry.span,
      );
    }

    result[canonical] = parseTraitAccent(
      item,
      `theme trait \`${canonical}\``,
      entry.span,
      options,
    );
  }

  return result;
}

function parseEdge(
  entry: ThemePropertyInput,
  name: string,
  options: ThemeCollectorOptions,
) {
  if (!isValueObject(entry.value)) {
    themeInvalid(
      options,
      `theme \`${name}\` edge must be an object`,
      entry.span,
    );

    return undefined;
  }

  return parseEdgeStyle(
    entry.value,
    `theme \`${name}\` edge`,
    entry.span,
    options,
  );
}

function parseGroup(
  entry: ThemePropertyInput,
  name: string,
  options: ThemeCollectorOptions,
) {
  if (!isValueObject(entry.value)) {
    themeInvalid(
      options,
      `theme \`${name}\` group must be an object`,
      entry.span,
    );

    return undefined;
  }

  return parseGroupStyle(
    entry.value,
    `theme \`${name}\` group`,
    entry.span,
    options,
  );
}

type GeometryToken = keyof ThemeGeometry;

const GEOMETRY_TOKENS: ReadonlySet<string> = new Set([
  "fontSize",
  "labelFontSize",
  "nodeGap",
  "layerGap",
  "padding",
  "groupPadding",
  "groupTitleHeight",
  "minNodeWidth",
  "nodeHeight",
  "iconSize",
  "iconPadding",
  "iconLabelGap",
  "imageWidth",
  "imageHeight",
]);

const POSITIVE_GEOMETRY: ReadonlySet<string> = new Set([
  "fontSize",
  "labelFontSize",
  "minNodeWidth",
  "nodeHeight",
  "iconSize",
  "imageWidth",
  "imageHeight",
]);

function isGeometryToken(key: string): key is GeometryToken {
  return GEOMETRY_TOKENS.has(key);
}

function parseGeometry(
  entry: ThemePropertyInput,
  name: string,
  options: ThemeCollectorOptions,
) {
  if (!isValueObject(entry.value)) {
    themeInvalid(
      options,
      `theme \`${name}\` geometry must be an object`,
      entry.span,
    );

    return undefined;
  }

  const result: {
    -readonly [Key in keyof ThemeGeometry]?: ThemeGeometry[Key];
  } = {};

  for (const [key, value] of Object.entries(entry.value)) {
    if (!isGeometryToken(key)) {
      themeInvalid(
        options,
        `theme \`${name}\` geometry option \`${key}\` is not supported and will be ignored`,
        entry.span,
      );

      continue;
    }

    const positive = POSITIVE_GEOMETRY.has(key);

    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      (positive ? value <= 0 : value < 0)
    ) {
      themeInvalid(
        options,
        `theme \`${name}\` geometry.${key} must be a finite number ${positive ? "greater than 0" : "greater than or equal to 0"}`,
        entry.span,
      );

      continue;
    }

    result[key] = value;
  }

  return Object.keys(result).length === 0 ? undefined : result;
}

function readTopLevelString(
  entry: ThemePropertyInput,
  label: string,
  options: ThemeCollectorOptions,
) {
  if (typeof entry.value === "string" && entry.value.length > 0) {
    return entry.value;
  }

  themeInvalid(options, `${label} must be a non-empty string`, entry.span);

  return undefined;
}
