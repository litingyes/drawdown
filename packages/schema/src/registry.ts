import { type TypeRef } from "@drawdown/core";

export type Capability =
  | "container"
  | "connectable"
  | "labelable"
  | "annotation-target"
  | "port";

export interface TypeDefinition {
  /** Canonical reference, e.g. `graph:service`. */
  readonly id: TypeRef;
  readonly vocabulary: string;
  readonly extends?: TypeRef;
  readonly capabilities: readonly Capability[];
  readonly shape?: string;
  readonly description?: string;
}

export interface TraitDefinition {
  readonly id: TypeRef;
  readonly vocabulary: string;
  readonly description?: string;
}

export interface Vocabulary {
  readonly prefix: string;
  readonly uri?: string;
  readonly version?: string;
  readonly types: readonly TypeDefinition[];
  readonly traits: readonly TraitDefinition[];
}

export interface ManifestType {
  readonly id: TypeRef;
  readonly extends?: TypeRef;
  readonly capabilities: readonly Capability[];
  readonly shape?: string;
  readonly description?: string;
}

export interface ManifestVocabulary {
  readonly prefix: string;
  readonly uri?: string;
  readonly version?: string;
  readonly types: readonly ManifestType[];
  readonly traits: readonly { id: TypeRef; description?: string }[];
}

/**
 * Machine-readable description of everything the compiler understands.
 * `drawdown schema --json` prints exactly this, so agents do not need to be
 * prompted with the whole language reference.
 */
export interface CapabilityManifest {
  readonly name: "drawdown";
  readonly formatVersion: string;
  readonly grammarVersion: string;
  readonly vocabularies: readonly ManifestVocabulary[];
  readonly limits: {
    readonly maxElements: number;
    readonly maxRelationships: number;
  };
}

export interface CapabilityRegistry {
  registerVocabulary(vocabulary: Vocabulary): void;
  vocabularies(): readonly Vocabulary[];
  hasVocabulary(prefix: string): boolean;
  canonicalizeTypeRef(ref: string, defaultPrefix?: string): TypeRef;
  resolveType(ref: string): TypeDefinition | undefined;
  resolveTrait(ref: string): TraitDefinition | undefined;
  capabilitiesOf(ref: string): ReadonlySet<Capability>;
  shapeOf(ref: string): string | undefined;
  manifest(): CapabilityManifest;
}

export const DEFAULT_TYPE: TypeRef = "graph:node";

export function canonicalizeTypeRef(ref: string, defaultPrefix = "graph") {
  const trimmed = ref.trim();

  if (trimmed.length === 0) return `${defaultPrefix}:node`;

  const colon = trimmed.indexOf(":");

  if (colon > 0) {
    return `${trimmed.slice(0, colon)}:${trimmed.slice(colon + 1)}`;
  }

  const dot = trimmed.indexOf(".");

  if (dot > 0) {
    return `${trimmed.slice(0, dot)}:${trimmed.slice(dot + 1)}`;
  }

  return `${defaultPrefix}:${trimmed}`;
}

interface ResolvedType {
  readonly definition: TypeDefinition;
  readonly capabilities: ReadonlySet<Capability>;
  readonly shape?: string;
}

export function createRegistry(initial: readonly Vocabulary[] = []) {
  const vocabularyMap = new Map<string, Vocabulary>();
  const typeMap = new Map<TypeRef, TypeDefinition>();
  const traitMap = new Map<TypeRef, TraitDefinition>();
  const resolvedTypeCache = new Map<TypeRef, ResolvedType>();

  const indexVocabulary = (vocabulary: Vocabulary) => {
    for (const type of vocabulary.types) {
      if (typeMap.has(type.id)) {
        throw new Error(`duplicate type definition: ${type.id}`);
      }

      typeMap.set(type.id, type);
    }

    for (const trait of vocabulary.traits) {
      if (traitMap.has(trait.id)) {
        throw new Error(`duplicate trait definition: ${trait.id}`);
      }

      traitMap.set(trait.id, trait);
    }
  };

  const resolve = (ref: string) => {
    const canonical = canonicalizeTypeRef(ref);
    const cached = resolvedTypeCache.get(canonical);

    if (cached) return cached;

    const definition = typeMap.get(canonical);

    if (!definition) return undefined;

    const capabilities = new Set<Capability>(definition.capabilities);
    let shape = definition.shape;
    let current: TypeDefinition | undefined = definition;
    const seen = new Set<TypeRef>([definition.id]);

    while (current?.extends) {
      const parent = typeMap.get(current.extends);

      if (!parent || seen.has(parent.id)) break;

      seen.add(parent.id);

      for (const capability of parent.capabilities)
        capabilities.add(capability);

      shape = shape ?? parent.shape;

      current = parent;
    }

    const resolved: ResolvedType = {
      definition,
      capabilities,
      ...(shape === undefined ? {} : { shape }),
    };

    resolvedTypeCache.set(canonical, resolved);

    return resolved;
  };

  const registry: CapabilityRegistry = {
    registerVocabulary(vocabulary) {
      if (vocabularyMap.has(vocabulary.prefix)) {
        throw new Error(`duplicate vocabulary prefix: ${vocabulary.prefix}`);
      }

      vocabularyMap.set(vocabulary.prefix, vocabulary);

      indexVocabulary(vocabulary);

      resolvedTypeCache.clear();
    },
    vocabularies() {
      return [...vocabularyMap.values()];
    },
    hasVocabulary(prefix) {
      return vocabularyMap.has(prefix);
    },
    canonicalizeTypeRef(ref, defaultPrefix = "graph") {
      return canonicalizeTypeRef(ref, defaultPrefix);
    },
    resolveType(ref) {
      return resolve(ref)?.definition;
    },
    resolveTrait(ref) {
      return traitMap.get(canonicalizeTypeRef(ref));
    },
    capabilitiesOf(ref) {
      return resolve(ref)?.capabilities ?? new Set<Capability>();
    },
    shapeOf(ref) {
      return resolve(ref)?.shape;
    },
    manifest() {
      return {
        name: "drawdown",
        formatVersion: "0.1",
        grammarVersion: "0.1",
        vocabularies: [...vocabularyMap.values()].map((vocabulary) => ({
          prefix: vocabulary.prefix,
          ...(vocabulary.uri === undefined ? {} : { uri: vocabulary.uri }),
          ...(vocabulary.version === undefined
            ? {}
            : { version: vocabulary.version }),
          types: vocabulary.types.map((type) => {
            const effective = resolve(type.id);

            return {
              id: type.id,
              ...(type.extends === undefined ? {} : { extends: type.extends }),
              capabilities: effective
                ? [...effective.capabilities]
                : type.capabilities,
              ...(effective?.shape === undefined
                ? {}
                : { shape: effective.shape }),
              ...(type.description === undefined
                ? {}
                : { description: type.description }),
            };
          }),
          traits: vocabulary.traits.map((trait) => ({
            id: trait.id,
            ...(trait.description === undefined
              ? {}
              : { description: trait.description }),
          })),
        })),
        limits: { maxElements: 10_000, maxRelationships: 20_000 },
      };
    },
  };

  for (const vocabulary of initial) registry.registerVocabulary(vocabulary);

  return registry;
}
