import { DIAGNOSTIC_CODES, type Diagnostic } from "@drawdown/core";
import { parseIconPack, type IconPack } from "@drawdown/icons";
import {
  builtinVocabularies,
  createRegistry,
  type CapabilityRegistry,
  type Vocabulary,
} from "@drawdown/schema";
import { type ThemeSpec } from "@drawdown/theme";
import { parseManifest } from "./manifest.ts";
import { collectExtensionThemes, readTheme, type ThemeEntry } from "./theme.ts";
import {
  DEFAULT_HOST_VERSION,
  EXTENSION_API_VERSION,
  type ExtensionHost,
  type ExtensionLoadOptions,
  type LoadedExtension,
} from "./types.ts";
import { readVocabulary } from "./vocabulary.ts";

interface AttemptContext {
  readonly host: ExtensionHost;
  readonly specifier: string;
  readonly apiVersion: string;
  readonly hostVersion: string;
  readonly registry: CapabilityRegistry;
  readonly vocabularies: readonly Vocabulary[];
  readonly typeIds: ReadonlySet<string>;
  readonly traitIds: ReadonlySet<string>;
  readonly prefixes: ReadonlySet<string>;
  readonly iconPackNames: ReadonlySet<string>;
  readonly extensionIds: ReadonlySet<string>;
  readonly diagnostics: Diagnostic[];
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function isSafeRelativePath(input: string) {
  if (input.length === 0) return false;

  if (input.startsWith("/") || input.startsWith("\\")) return false;

  if (/^[A-Za-z]:/.test(input)) return false;

  return !input.split(/[\\/]/).includes("..");
}

function providePath(root: string, relativePath: string) {
  const base = root.endsWith("/") || root.endsWith("\\") ? root : `${root}/`;

  return `${base}${relativePath.replace(/^\.\//, "")}`;
}

function reportError(
  diagnostics: Diagnostic[],
  path: string,
  code: (typeof DIAGNOSTIC_CODES)["extensionInvalid" | "extensionConflict"],
  message: string,
) {
  diagnostics.push({ code, severity: "error", message, path });
}

function readPackageJson(source: {
  readonly root: string;
  readonly packageJson: unknown;
}) {
  return isRecord(source.packageJson) ? source.packageJson : undefined;
}

function resolveProvide(
  context: AttemptContext,
  root: string,
  relativePath: string,
  field: string,
) {
  if (!isSafeRelativePath(relativePath)) {
    reportError(
      context.diagnostics,
      providePath(root, relativePath),
      DIAGNOSTIC_CODES.extensionInvalid,
      `${field} path \`${relativePath}\` must stay inside the extension package`,
    );

    return undefined;
  }

  return providePath(root, relativePath);
}

function readJsonAt(
  context: AttemptContext,
  root: string,
  relativePath: string,
  path: string,
) {
  try {
    return context.host.readJson(root, relativePath);
  } catch (error) {
    reportError(
      context.diagnostics,
      path,
      DIAGNOSTIC_CODES.extensionInvalid,
      `cannot read \`${relativePath}\`: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );

    return undefined;
  }
}

function loadVocabulary(
  context: AttemptContext,
  root: string,
  relativePath: string,
) {
  const path = resolveProvide(context, root, relativePath, "vocabulary");

  if (path === undefined) return undefined;

  const json = readJsonAt(context, root, relativePath, path);

  if (json === undefined) return undefined;

  return readVocabulary(json, {
    path,
    prefixes: context.prefixes,
    typeIds: context.typeIds,
    traitIds: context.traitIds,
    diagnostics: context.diagnostics,
  });
}

function loadThemes(
  context: AttemptContext,
  root: string,
  spec: readonly { readonly name: string; readonly path: string }[],
) {
  const entries: ThemeEntry[] = [];

  for (const theme of spec) {
    const path = resolveProvide(context, root, theme.path, "theme");

    if (path === undefined) return undefined;

    const json = readJsonAt(context, root, theme.path, path);

    if (json === undefined) return undefined;

    const value = readTheme(json, path, context.diagnostics);

    if (value === undefined) return undefined;

    entries.push({ name: theme.name, path, value });
  }

  return entries;
}

function loadIconPacks(
  context: AttemptContext,
  root: string,
  spec: readonly { readonly name: string; readonly path: string }[],
) {
  const packs: IconPack[] = [];

  for (const entry of spec) {
    const path = resolveProvide(context, root, entry.path, "icon pack");

    if (path === undefined) return undefined;

    const json = readJsonAt(context, root, entry.path, path);

    if (json === undefined) return undefined;

    const result = parseIconPack(entry.name, json);

    if (result.status === "invalid") {
      reportError(
        context.diagnostics,
        path,
        DIAGNOSTIC_CODES.extensionInvalid,
        `icon pack \`${entry.name}\` is invalid: ${result.reason}`,
      );

      return undefined;
    }

    if (
      context.iconPackNames.has(entry.name) ||
      packs.some((pack) => pack.name === entry.name)
    ) {
      reportError(
        context.diagnostics,
        path,
        DIAGNOSTIC_CODES.extensionConflict,
        `duplicate icon pack \`${entry.name}\``,
      );

      return undefined;
    }

    packs.push(result.pack);
  }

  return packs;
}

function tryExtension(context: AttemptContext) {
  let source: { readonly root: string; readonly packageJson: unknown };

  try {
    const resolved = context.host.resolve(context.specifier);

    if (resolved === undefined) {
      reportError(
        context.diagnostics,
        context.specifier,
        DIAGNOSTIC_CODES.extensionInvalid,
        `cannot resolve extension \`${context.specifier}\``,
      );

      return undefined;
    }

    source = resolved;
  } catch (error) {
    reportError(
      context.diagnostics,
      context.specifier,
      DIAGNOSTIC_CODES.extensionInvalid,
      `cannot resolve extension \`${context.specifier}\`: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );

    return undefined;
  }

  const packageJson = readPackageJson(source);

  if (packageJson === undefined) {
    reportError(
      context.diagnostics,
      providePath(source.root, "package.json"),
      DIAGNOSTIC_CODES.extensionInvalid,
      "package.json must be a JSON object",
    );

    return undefined;
  }

  const manifestValue = packageJson["drawdown"];

  if (!isRecord(manifestValue)) {
    reportError(
      context.diagnostics,
      providePath(source.root, "package.json"),
      DIAGNOSTIC_CODES.extensionInvalid,
      "package.json has no `drawdown` manifest object",
    );

    return undefined;
  }

  const manifest = parseManifest(manifestValue, {
    path: providePath(source.root, "package.json"),
    apiVersion: context.apiVersion,
    hostVersion: context.hostVersion,
    diagnostics: context.diagnostics,
  });

  if (manifest === undefined) return undefined;

  if (context.extensionIds.has(manifest.id)) {
    reportError(
      context.diagnostics,
      providePath(source.root, "package.json"),
      DIAGNOSTIC_CODES.extensionConflict,
      `duplicate extension id \`${manifest.id}\``,
    );

    return undefined;
  }

  const staged: Vocabulary[] = [];
  const stagedTypeIds = new Set(context.typeIds);
  const stagedTraitIds = new Set(context.traitIds);
  const stagedPrefixes = new Set(context.prefixes);
  let registry = context.registry;

  for (const relativePath of manifest.vocabularies) {
    const vocabulary = loadVocabulary(
      {
        ...context,
        prefixes: stagedPrefixes,
        typeIds: stagedTypeIds,
        traitIds: stagedTraitIds,
      },
      source.root,
      relativePath,
    );

    if (vocabulary === undefined) return undefined;

    try {
      registry = createRegistry([
        ...context.vocabularies,
        ...staged,
        vocabulary,
      ]);
    } catch (error) {
      reportError(
        context.diagnostics,
        providePath(source.root, relativePath),
        DIAGNOSTIC_CODES.extensionConflict,
        `cannot register vocabulary \`${vocabulary.prefix}\`: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );

      return undefined;
    }

    staged.push(vocabulary);

    stagedPrefixes.add(vocabulary.prefix);

    for (const type of vocabulary.types) stagedTypeIds.add(type.id);

    for (const trait of vocabulary.traits) stagedTraitIds.add(trait.id);
  }

  const themes = loadThemes(context, source.root, manifest.themes);

  if (themes === undefined) return undefined;

  const iconPacks = loadIconPacks(context, source.root, manifest.iconPacks);

  if (iconPacks === undefined) return undefined;

  return {
    registry,
    vocabularies: staged,
    themes,
    iconPacks,
    loaded: {
      specifier: context.specifier,
      id: manifest.id,
      root: source.root,
      vocabularies: manifest.vocabularies,
      themes: manifest.themes.map((theme) => theme.name),
      iconPacks: manifest.iconPacks.map((pack) => pack.name),
    },
  };
}

function collectIds(vocabularies: readonly Vocabulary[]) {
  const typeIds = new Set<string>();
  const traitIds = new Set<string>();
  const prefixes = new Set<string>();

  for (const vocabulary of vocabularies) {
    prefixes.add(vocabulary.prefix);

    for (const type of vocabulary.types) typeIds.add(type.id);

    for (const trait of vocabulary.traits) traitIds.add(trait.id);
  }

  return { typeIds, traitIds, prefixes };
}

/**
 * Load declarative extensions in order. Each extension is all-or-nothing:
 * a manifest, vocabulary or theme failure never leaves a partial vocabulary
 * registered. Incompatible extensions are skipped with a warning.
 */
export function loadExtensions(
  host: ExtensionHost,
  specifiers: readonly string[],
  options: ExtensionLoadOptions = {},
) {
  const diagnostics: Diagnostic[] = [];
  const loaded: LoadedExtension[] = [];
  const themeEntries: ThemeEntry[] = [];
  const extensionIds = new Set<string>();
  const iconPackNames = new Set<string>();
  const iconPacks: IconPack[] = [];

  let registry = options.base ?? createRegistry(builtinVocabularies());
  const vocabularies: Vocabulary[] = [...registry.vocabularies()];
  let ids = collectIds(vocabularies);

  for (const specifier of specifiers) {
    const attempt = tryExtension({
      host,
      specifier,
      apiVersion: options.apiVersion ?? EXTENSION_API_VERSION,
      hostVersion: options.hostVersion ?? DEFAULT_HOST_VERSION,
      registry,
      vocabularies,
      typeIds: ids.typeIds,
      traitIds: ids.traitIds,
      prefixes: ids.prefixes,
      iconPackNames,
      extensionIds,
      diagnostics,
    });

    if (attempt === undefined) continue;

    registry = attempt.registry;

    for (const vocabulary of attempt.vocabularies)
      vocabularies.push(vocabulary);

    ids = collectIds(vocabularies);

    extensionIds.add(attempt.loaded.id);

    loaded.push(attempt.loaded);

    for (const theme of attempt.themes) themeEntries.push(theme);

    for (const pack of attempt.iconPacks) {
      iconPacks.push(pack);

      iconPackNames.add(pack.name);
    }
  }

  const themes: ThemeSpec[] = collectExtensionThemes(
    themeEntries,
    registry,
    diagnostics,
  );

  return { registry, themes, iconPacks, loaded, diagnostics };
}
