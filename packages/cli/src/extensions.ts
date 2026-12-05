import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { formatDiagnostics } from "@drawdown/core";
import {
  EXTENSION_API_VERSION,
  loadExtensions,
  type ExtensionHost,
} from "@drawdown/extensions";
import {
  builtinVocabularies,
  createRegistry,
  type CapabilityRegistry,
} from "@drawdown/schema";
import { type IconPack } from "@drawdown/icons";
import { type ThemeSpec } from "@drawdown/theme";
import { flagValues, type ParsedArgs } from "./args.ts";
import { type CliIo } from "./io.ts";
import { VERSION } from "./version.ts";

export interface ExtensionContext {
  readonly registry: CapabilityRegistry;
  readonly themes: readonly ThemeSpec[];
  readonly iconPacks: readonly IconPack[];
}

function packageRootOf(specifier: string) {
  const local = resolve(specifier);

  if (local.endsWith("package.json") && existsSync(local)) {
    return dirname(local);
  }

  if (existsSync(join(local, "package.json"))) {
    return local;
  }

  const pathLike =
    isAbsolute(specifier) ||
    specifier.startsWith("./") ||
    specifier.startsWith("../") ||
    specifier === "." ||
    specifier === "..";

  if (pathLike) return undefined;

  const requireFromCwd = createRequire(join(process.cwd(), "package.json"));

  try {
    const entry = requireFromCwd.resolve(specifier);
    let directory = dirname(entry);

    while (true) {
      if (existsSync(join(directory, "package.json"))) return directory;

      const parent = dirname(directory);

      if (parent === directory) return undefined;

      directory = parent;
    }
  } catch {
    try {
      return dirname(requireFromCwd.resolve(`${specifier}/package.json`));
    } catch {
      return undefined;
    }
  }
}

export const nodeExtensionHost: ExtensionHost = {
  resolve(specifier) {
    const root = packageRootOf(specifier);

    if (root === undefined) return undefined;

    return {
      root,
      packageJson: JSON.parse(
        readFileSync(join(root, "package.json"), "utf8"),
      ) as unknown,
    };
  },
  readJson(root, relativePath) {
    const base = resolve(root);
    const target = resolve(base, relativePath);
    const prefix = base.endsWith(sep) ? base : `${base}${sep}`;

    if (target !== base && !target.startsWith(prefix)) {
      throw new Error(`path \`${relativePath}\` escapes the extension package`);
    }

    return JSON.parse(readFileSync(target, "utf8")) as unknown;
  },
};

export function loadExtensionContext(args: ParsedArgs, io: CliIo) {
  const specifiers = flagValues(args, "--extension");

  if (specifiers.length === 0) {
    return {
      registry: createRegistry(builtinVocabularies()),
      themes: [],
      iconPacks: [],
    } satisfies ExtensionContext;
  }

  const result = loadExtensions(nodeExtensionHost, specifiers, {
    hostVersion: VERSION,
    apiVersion: EXTENSION_API_VERSION,
  });

  if (result.diagnostics.length > 0) {
    io.err(`${formatDiagnostics(result.diagnostics)}\n`);
  }

  if (
    result.diagnostics.some((diagnostic) => diagnostic.severity === "error")
  ) {
    return null;
  }

  return {
    registry: result.registry,
    themes: result.themes,
    iconPacks: result.iconPacks,
  };
}
