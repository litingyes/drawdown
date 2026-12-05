import { type Diagnostic } from "@drawdown/core";
import { type IconPack } from "@drawdown/icons";
import { type CapabilityRegistry } from "@drawdown/schema";
import { type ThemeSpec } from "@drawdown/theme";

/** Host interface version an extension manifest must target. */
export const EXTENSION_API_VERSION = "0.1";

/** Version used when a host does not pass its own release version. */
export const DEFAULT_HOST_VERSION = "0.1.0";

export interface ExtensionManifest {
  readonly apiVersion: string;
  readonly id: string;
  readonly engines?: { readonly drawdown?: string };
  readonly provides?: {
    readonly vocabularies?: readonly string[];
    readonly themes?: readonly {
      readonly name: string;
      readonly path: string;
    }[];
    readonly iconPacks?: readonly {
      readonly name: string;
      readonly path: string;
    }[];
    readonly [kind: string]: unknown;
  };
  readonly permissions?: readonly string[];
}

export interface ExtensionSource {
  /** Absolute directory or package root the provide paths resolve against. */
  readonly root: string;
  /** Parsed `package.json` contents. */
  readonly packageJson: unknown;
}

/**
 * The host owns resolution and file access; the loader only composes data.
 * Every method is synchronous to match the synchronous compiler.
 */
export interface ExtensionHost {
  resolve(specifier: string): ExtensionSource | undefined;
  readJson(root: string, relativePath: string): unknown;
}

export interface ExtensionLoadOptions {
  /** Registry to extend; defaults to the built-in core and graph vocabularies. */
  readonly base?: CapabilityRegistry;
  /** Version matched against `engines.drawdown`; defaults to 0.1.0. */
  readonly hostVersion?: string;
  /** Version matched against `apiVersion`; defaults to 0.1. */
  readonly apiVersion?: string;
}

export interface LoadedExtension {
  readonly specifier: string;
  readonly id: string;
  readonly root: string;
  readonly vocabularies: readonly string[];
  readonly themes: readonly string[];
  readonly iconPacks: readonly string[];
}

export interface ExtensionLoadResult {
  readonly registry: CapabilityRegistry;
  readonly themes: readonly ThemeSpec[];
  readonly iconPacks: readonly IconPack[];
  readonly loaded: readonly LoadedExtension[];
  readonly diagnostics: readonly Diagnostic[];
}
