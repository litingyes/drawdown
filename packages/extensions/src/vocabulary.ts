import { DIAGNOSTIC_CODES, type Diagnostic } from "@drawdown/core";
import {
  assertPropertySchema,
  canonicalizeTypeRef,
  type Capability,
  type PropertySchema,
  type TraitDefinition,
  type TypeDefinition,
} from "@drawdown/schema";

export interface VocabularyOptions {
  readonly path: string;
  readonly prefixes: ReadonlySet<string>;
  readonly typeIds: ReadonlySet<string>;
  readonly traitIds: ReadonlySet<string>;
  readonly diagnostics: Diagnostic[];
}

const CAPABILITIES: ReadonlySet<string> = new Set([
  "container",
  "connectable",
  "labelable",
  "annotation-target",
  "port",
]);

const PREFIX = /^[A-Za-z_][A-Za-z0-9_-]*$/;

const QUALIFIED_NAME =
  /^[A-Za-z_][A-Za-z0-9_-]*(?:\.[A-Za-z_][A-Za-z0-9_-]*)*$/;

const TYPE_REFERENCE =
  /^[A-Za-z_][A-Za-z0-9_-]*(?:(?::|\.)[A-Za-z_][A-Za-z0-9_-]*)*$/;

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function isCapability(value: string): value is Capability {
  return CAPABILITIES.has(value);
}

function isPropertySchema(input: unknown): input is PropertySchema {
  return typeof input === "object" && input !== null;
}

function reportError(options: VocabularyOptions, message: string) {
  options.diagnostics.push({
    code: DIAGNOSTIC_CODES.extensionInvalid,
    severity: "error",
    message,
    path: options.path,
  });
}

function reportConflict(options: VocabularyOptions, message: string) {
  options.diagnostics.push({
    code: DIAGNOSTIC_CODES.extensionConflict,
    severity: "error",
    message,
    path: options.path,
  });
}

function typeReference(input: unknown) {
  if (typeof input !== "string" || !TYPE_REFERENCE.test(input)) {
    return undefined;
  }

  return canonicalizeTypeRef(input);
}

function readCapabilities(
  input: unknown,
  id: string,
  options: VocabularyOptions,
) {
  if (input === undefined) return [];

  if (!Array.isArray(input)) {
    reportError(options, `type \`${id}\` capabilities must be an array`);

    return undefined;
  }

  const capabilities: Capability[] = [];

  for (const entry of input) {
    if (typeof entry !== "string" || !isCapability(entry)) {
      reportError(
        options,
        `type \`${id}\` has an unknown capability \`${String(entry)}\``,
      );

      return undefined;
    }

    capabilities.push(entry);
  }

  return capabilities;
}

function readSchema(
  input: unknown,
  kind: "type" | "trait",
  id: string,
  options: VocabularyOptions,
) {
  if (input === undefined) return undefined;

  if (!isRecord(input) || !isPropertySchema(input)) {
    reportError(options, `${kind} \`${id}\` schema must be an object`);

    return undefined;
  }

  try {
    assertPropertySchema(input, { kind, id }, { root: true });
  } catch (error) {
    reportError(
      options,
      `${kind} \`${id}\` schema is invalid: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );

    return undefined;
  }

  return input;
}

function readTypes(
  input: unknown,
  prefix: string,
  options: VocabularyOptions,
  localTypeIds: Set<string>,
) {
  if (input === undefined) return [];

  if (!Array.isArray(input)) {
    reportError(options, "vocabulary `types` must be an array");

    return undefined;
  }

  const types: TypeDefinition[] = [];

  for (const entry of input) {
    if (!isRecord(entry)) {
      reportError(options, "every vocabulary type must be an object");

      return undefined;
    }

    const id = entry["id"];

    if (
      typeof id !== "string" ||
      !id.startsWith(`${prefix}:`) ||
      !QUALIFIED_NAME.test(id.slice(prefix.length + 1))
    ) {
      reportError(
        options,
        `type id \`${String(id)}\` must be a qualified name under prefix \`${prefix}\``,
      );

      return undefined;
    }

    if (localTypeIds.has(id) || options.typeIds.has(id)) {
      reportConflict(options, `duplicate type definition \`${id}\``);

      return undefined;
    }

    localTypeIds.add(id);

    const capabilities = readCapabilities(entry["capabilities"], id, options);

    if (capabilities === undefined) return undefined;

    const schema = readSchema(entry["schema"], "type", id, options);

    if (entry["schema"] !== undefined && schema === undefined) return undefined;

    const shape = entry["shape"];

    if (shape !== undefined && typeof shape !== "string") {
      reportError(options, `type \`${id}\` shape must be a string`);

      return undefined;
    }

    const description = entry["description"];

    if (description !== undefined && typeof description !== "string") {
      reportError(options, `type \`${id}\` description must be a string`);

      return undefined;
    }

    const extendsId = entry["extends"];

    if (extendsId !== undefined && typeReference(extendsId) === undefined) {
      reportError(options, `type \`${id}\` extends must be a qualified name`);

      return undefined;
    }

    const canonicalExtends =
      extendsId === undefined ? undefined : typeReference(extendsId);

    types.push({
      id,
      vocabulary: prefix,
      ...(canonicalExtends === undefined ? {} : { extends: canonicalExtends }),
      capabilities,
      ...(shape === undefined ? {} : { shape }),
      ...(schema === undefined ? {} : { schema }),
      ...(description === undefined ? {} : { description }),
    });
  }

  return types;
}

function readTraits(
  input: unknown,
  prefix: string,
  options: VocabularyOptions,
  localTraitIds: Set<string>,
) {
  if (input === undefined) return [];

  if (!Array.isArray(input)) {
    reportError(options, "vocabulary `traits` must be an array");

    return undefined;
  }

  const traits: TraitDefinition[] = [];

  for (const entry of input) {
    if (!isRecord(entry)) {
      reportError(options, "every vocabulary trait must be an object");

      return undefined;
    }

    const id = entry["id"];

    if (
      typeof id !== "string" ||
      !id.startsWith(`${prefix}:`) ||
      !QUALIFIED_NAME.test(id.slice(prefix.length + 1))
    ) {
      reportError(
        options,
        `trait id \`${String(id)}\` must be a qualified name under prefix \`${prefix}\``,
      );

      return undefined;
    }

    if (localTraitIds.has(id) || options.traitIds.has(id)) {
      reportConflict(options, `duplicate trait definition \`${id}\``);

      return undefined;
    }

    localTraitIds.add(id);

    const schema = readSchema(entry["schema"], "trait", id, options);

    if (entry["schema"] !== undefined && schema === undefined) return undefined;

    const description = entry["description"];

    if (description !== undefined && typeof description !== "string") {
      reportError(options, `trait \`${id}\` description must be a string`);

      return undefined;
    }

    traits.push({
      id,
      vocabulary: prefix,
      ...(schema === undefined ? {} : { schema }),
      ...(description === undefined ? {} : { description }),
    });
  }

  return traits;
}

/**
 * Validate one vocabulary document and turn it into a registry `Vocabulary`.
 * IDs must stay inside the declared prefix; inheritance is checked after the
 * whole vocabulary is known so a type may extend a later sibling.
 */
export function readVocabulary(input: unknown, options: VocabularyOptions) {
  if (!isRecord(input)) {
    reportError(options, "vocabulary file must be an object");

    return undefined;
  }

  const prefix = input["prefix"];

  if (typeof prefix !== "string" || !PREFIX.test(prefix)) {
    reportError(options, "vocabulary `prefix` must be an identifier");

    return undefined;
  }

  if (options.prefixes.has(prefix)) {
    reportConflict(options, `duplicate vocabulary prefix \`${prefix}\``);

    return undefined;
  }

  const uri = input["uri"];
  const version = input["version"];

  if (uri !== undefined && typeof uri !== "string") {
    reportError(options, "vocabulary `uri` must be a string");

    return undefined;
  }

  if (version !== undefined && typeof version !== "string") {
    reportError(options, "vocabulary `version` must be a string");

    return undefined;
  }

  const localTypeIds = new Set<string>();
  const localTraitIds = new Set<string>();

  const types = readTypes(input["types"], prefix, options, localTypeIds);

  if (types === undefined) return undefined;

  const traits = readTraits(input["traits"], prefix, options, localTraitIds);

  if (traits === undefined) return undefined;

  for (const type of types) {
    if (type.extends === undefined) continue;

    if (!localTypeIds.has(type.extends) && !options.typeIds.has(type.extends)) {
      reportError(
        options,
        `type \`${type.id}\` extends unknown type \`${type.extends}\``,
      );

      return undefined;
    }
  }

  return {
    prefix,
    ...(uri === undefined ? {} : { uri }),
    ...(version === undefined ? {} : { version }),
    types,
    traits,
  };
}
