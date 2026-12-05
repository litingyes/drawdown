import {
  DIAGNOSTIC_CODES,
  type Diagnostic,
  type DiagnosticCode,
} from "@drawdown/core";
import { isDrawdownRange, satisfiesDrawdownRange } from "./version.ts";

export interface ParsedManifest {
  readonly id: string;
  readonly vocabularies: readonly string[];
  readonly themes: readonly {
    readonly name: string;
    readonly path: string;
  }[];
  readonly iconPacks: readonly {
    readonly name: string;
    readonly path: string;
  }[];
}

export interface ManifestOptions {
  readonly path: string;
  readonly apiVersion: string;
  readonly hostVersion: string;
  readonly diagnostics: Diagnostic[];
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function reportError(options: ManifestOptions, message: string) {
  options.diagnostics.push({
    code: DIAGNOSTIC_CODES.extensionInvalid,
    severity: "error",
    message,
    path: options.path,
  });
}

function reportWarning(
  options: ManifestOptions,
  code: DiagnosticCode,
  message: string,
) {
  options.diagnostics.push({
    code,
    severity: "warning",
    message,
    path: options.path,
  });
}

function readVocabularies(input: unknown, options: ManifestOptions) {
  if (input === undefined) return [];

  if (!Array.isArray(input)) {
    reportError(options, "`provides.vocabularies` must be an array");

    return undefined;
  }

  const paths: string[] = [];

  for (const entry of input) {
    if (typeof entry !== "string" || entry.length === 0) {
      reportError(
        options,
        "`provides.vocabularies` entries must be non-empty strings",
      );

      return undefined;
    }

    paths.push(entry);
  }

  return paths;
}

function readIconPacks(input: unknown, options: ManifestOptions) {
  if (input === undefined) return [];

  if (!Array.isArray(input)) {
    reportError(options, "`provides.iconPacks` must be an array");

    return undefined;
  }

  const packs: { name: string; path: string }[] = [];

  for (const entry of input) {
    if (
      !isRecord(entry) ||
      typeof entry["name"] !== "string" ||
      entry["name"].length === 0 ||
      typeof entry["path"] !== "string" ||
      entry["path"].length === 0
    ) {
      reportError(
        options,
        "`provides.iconPacks` entries must be `{ name, path }` strings",
      );

      return undefined;
    }

    packs.push({ name: entry["name"], path: entry["path"] });
  }

  return packs;
}

function readThemes(input: unknown, options: ManifestOptions) {
  if (input === undefined) return [];

  if (!Array.isArray(input)) {
    reportError(options, "`provides.themes` must be an array");

    return undefined;
  }

  const themes: { name: string; path: string }[] = [];

  for (const entry of input) {
    if (
      !isRecord(entry) ||
      typeof entry["name"] !== "string" ||
      entry["name"].length === 0 ||
      typeof entry["path"] !== "string" ||
      entry["path"].length === 0
    ) {
      reportError(
        options,
        "`provides.themes` entries must be `{ name, path }` strings",
      );

      return undefined;
    }

    themes.push({ name: entry["name"], path: entry["path"] });
  }

  return themes;
}

/**
 * Validate the `drawdown` field of a package manifest and normalize the
 * provide lists. Incompatible extensions are reported as warnings and skipped.
 */
export function parseManifest(input: unknown, options: ManifestOptions) {
  if (!isRecord(input)) {
    reportError(options, "the `drawdown` manifest must be an object");

    return undefined;
  }

  const apiVersion = input["apiVersion"];

  if (typeof apiVersion !== "string") {
    reportError(options, "`drawdown.apiVersion` must be a string");

    return undefined;
  }

  if (apiVersion !== options.apiVersion) {
    reportWarning(
      options,
      DIAGNOSTIC_CODES.extensionIncompatible,
      `extension apiVersion \`${apiVersion}\` does not match host apiVersion \`${options.apiVersion}\``,
    );

    return undefined;
  }

  const id = input["id"];

  if (typeof id !== "string" || id.length === 0) {
    reportError(options, "`drawdown.id` must be a non-empty string");

    return undefined;
  }

  const engines = input["engines"];

  if (engines !== undefined && !isRecord(engines)) {
    reportError(options, "`drawdown.engines` must be an object");

    return undefined;
  }

  const range = isRecord(engines) ? engines["drawdown"] : undefined;

  if (range !== undefined) {
    if (typeof range !== "string") {
      reportError(options, "`drawdown.engines.drawdown` must be a string");

      return undefined;
    }

    if (!isDrawdownRange(range)) {
      reportError(
        options,
        `\`drawdown.engines.drawdown\` range \`${range}\` is not supported`,
      );

      return undefined;
    }

    if (!satisfiesDrawdownRange(options.hostVersion, range)) {
      reportWarning(
        options,
        DIAGNOSTIC_CODES.extensionIncompatible,
        `extension requires drawdown \`${range}\`, host is \`${options.hostVersion}\``,
      );

      return undefined;
    }
  }

  const permissions = input["permissions"];

  if (
    permissions !== undefined &&
    (!Array.isArray(permissions) ||
      !permissions.every((permission) => typeof permission === "string"))
  ) {
    reportError(options, "`drawdown.permissions` must be an array of strings");

    return undefined;
  }

  const provides = input["provides"];

  if (provides !== undefined && !isRecord(provides)) {
    reportError(options, "`drawdown.provides` must be an object");

    return undefined;
  }

  const entries = isRecord(provides) ? provides : {};

  for (const key of Object.keys(entries)) {
    if (key === "vocabularies" || key === "themes" || key === "iconPacks")
      continue;

    reportWarning(
      options,
      DIAGNOSTIC_CODES.extensionUnsupported,
      `provide kind \`${key}\` is not supported in this version and will be ignored`,
    );
  }

  const vocabularies = readVocabularies(entries["vocabularies"], options);

  if (vocabularies === undefined) return undefined;

  const themes = readThemes(entries["themes"], options);

  if (themes === undefined) return undefined;

  const iconPacks = readIconPacks(entries["iconPacks"], options);

  if (iconPacks === undefined) return undefined;

  return { id, vocabularies, themes, iconPacks };
}
