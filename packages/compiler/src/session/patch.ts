import {
  DEFAULT_MODEL_ID,
  hasErrors,
  type CompilationState,
  type Diagnostic,
  type DraftDocument,
  type DraftElement,
  type DraftRelationship,
  type Id,
  type SemanticDocument,
  type SourceFile,
} from "@drawdown/core";
import {
  type EdgeDeclaration,
  type GroupDeclaration,
  type NodeDeclaration,
  type ParseResult,
  type TextChange,
} from "@drawdown/language";
import {
  DEFAULT_TYPE,
  canonicalizeTypeRef,
  type CapabilityRegistry,
} from "@drawdown/schema";
import { extractExplicitId } from "../draft.ts";
import { operatorType } from "../edges.ts";
import { propertyRecord } from "../properties.ts";
import {
  sessionSyntax,
  type SessionSnapshot,
  type UnitSnapshot,
} from "./syntax.ts";
import { validateDraft } from "../validator.ts";
import { sessionMapping } from "./mapping.ts";

interface PatchOptions {
  readonly strict: boolean;
  readonly registry: CapabilityRegistry;
}

interface MutableModel {
  readonly kind: "graph";
  readonly id: Id;
  readonly elements: Record<Id, DraftElement>;
  readonly relationships: Record<Id, DraftRelationship>;
}

export function patchSession(
  previous: SessionSnapshot,
  nextUnits: ReadonlyMap<string, UnitSnapshot>,
  nextTopology: string,
  parsed: ParseResult,
  source: SourceFile,
  change: TextChange,
  options: PatchOptions,
) {
  if (previous.state.status !== "valid") return null;

  if (previous.parseDiagnostics.length > 0) return null;

  if (previous.resolvedDiagnostics.length > 0) return null;

  if (parsed.diagnostics.length > 0) return null;

  if (previous.topology !== nextTopology) return null;

  if (!sessionMapping.canRemapSpans(previous, change, false)) return null;

  const changed = sessionSyntax.changedPaths(previous.units, nextUnits);

  if (changed.length === 0) return null;

  const base = cloneDraft(previous.draft);
  const model = base.models[DEFAULT_MODEL_ID];

  if (model === undefined) return null;

  for (const path of changed) {
    const unit = nextUnits.get(path);

    if (unit === undefined) return null;

    if (unit.statement.kind === "node" || unit.statement.kind === "group") {
      const id = previous.ids.elementIds.get(path);

      if (id === undefined) return null;

      const before = model.elements[id];

      if (before === undefined) return null;

      const element = buildElement(
        unit.statement,
        id,
        before,
        options.registry,
      );

      if (element === null) return null;

      model.elements[id] = element;

      continue;
    }

    if (unit.statement.kind === "edge") {
      const ids = previous.ids.relationshipIds.get(path);

      if (ids === undefined || ids.length !== 1) return null;

      const id = ids[0]!;
      const before = model.relationships[id];

      if (before === undefined) return null;

      const relationship = buildRelationship(
        unit.statement,
        id,
        before,
        options.registry,
      );

      if (relationship === null) return null;

      model.relationships[id] = relationship;

      continue;
    }

    return null;
  }

  const annotations = sessionSyntax.buildAnnotations(nextUnits, previous.ids);

  if (annotations === null) return null;

  const draft: DraftDocument = {
    formatVersion: base.formatVersion,
    documentId: base.documentId,
    models: base.models,
    ...(annotations.length === 0 ? {} : { annotations }),
  };

  const spanById = sessionMapping.mapSpanById(previous.spanById, change);

  const validated = validateDraft(draft, {
    strict: options.strict,
    registry: options.registry,
    path: source.path,
    spans: spanById,
  });

  const diagnostics = [...parsed.diagnostics, ...validated.diagnostics];
  const state = stateOf(diagnostics, validated.document, draft);
  const changedSpans = new Set(changed);

  return {
    parsed,
    source,
    state,
    draft,
    spanById: sessionMapping.remapSpanById(
      previous,
      nextUnits,
      changedSpans,
      change,
    ),
    locations: sessionMapping.remapLocations(
      previous,
      nextUnits,
      changedSpans,
      change,
    ),
    references: sessionMapping.remapReferences(
      previous,
      nextUnits,
      changedSpans,
      change,
    ),
    views: previous.views,
    themes: previous.themes,
    imports: previous.imports,
    parseDiagnostics: parsed.diagnostics,
    resolvedDiagnostics: [],
    validatedDiagnostics: validated.diagnostics,
    units: nextUnits,
    topology: nextTopology,
    ids: previous.ids,
    sites: sessionSyntax.pruneSites(previous.sites, nextUnits),
  } satisfies SessionSnapshot;
}

function buildElement(
  statement: NodeDeclaration | GroupDeclaration,
  id: Id,
  before: DraftElement,
  registry: CapabilityRegistry,
) {
  if (statement.kind === "group") {
    return {
      kind: "element",
      id,
      type: "graph:group",
      name: statement.label ?? statement.alias,
      traits: [],
      properties: {},
      ...(before.parent === undefined ? {} : { parent: before.parent }),
    } satisfies DraftElement;
  }

  const properties = propertyRecord(statement.properties);
  const explicit = extractExplicitId(properties);

  if (explicit.invalid !== undefined) return null;

  const type = canonicalizeTypeRef(statement.type ?? DEFAULT_TYPE);

  if (!registry.resolveType(type)) return null;

  const traits: string[] = [];

  for (const raw of statement.traits) {
    const trait = canonicalizeTypeRef(raw);

    if (!registry.resolveTrait(trait)) return null;

    traits.push(trait);
  }

  return {
    kind: "element",
    id,
    type,
    name: statement.label ?? statement.alias,
    traits,
    properties: explicit.rest,
    ...(before.parent === undefined ? {} : { parent: before.parent }),
  } satisfies DraftElement;
}

function buildRelationship(
  statement: EdgeDeclaration,
  id: Id,
  before: DraftRelationship,
  registry: CapabilityRegistry,
) {
  const properties = propertyRecord(statement.properties);
  const explicit = extractExplicitId(properties);

  if (explicit.invalid !== undefined) return null;

  const traits: string[] = [];

  for (const raw of statement.traits) {
    const trait = canonicalizeTypeRef(raw);

    if (!registry.resolveTrait(trait)) return null;

    traits.push(trait);
  }

  return {
    kind: "relationship",
    id,
    type: operatorType(statement.operator),
    ...(statement.label === undefined ? {} : { name: statement.label }),
    traits,
    properties: explicit.rest,
    ends: before.ends,
  } satisfies DraftRelationship;
}

function cloneDraft(draft: DraftDocument) {
  const models: Record<Id, MutableModel> = {};

  for (const [modelId, model] of Object.entries(draft.models)) {
    models[modelId] = {
      kind: "graph",
      id: model.id,
      elements: { ...model.elements },
      relationships: { ...model.relationships },
    };
  }

  return {
    formatVersion: draft.formatVersion,
    documentId: draft.documentId,
    models,
  };
}

function stateOf(
  diagnostics: readonly Diagnostic[],
  document: SemanticDocument | null,
  draft: DraftDocument,
) {
  if (hasErrors(diagnostics)) {
    return { status: "invalid", draft, diagnostics } satisfies CompilationState;
  }

  if (document !== null) {
    return {
      status: "valid",
      document,
      diagnostics,
    } satisfies CompilationState;
  }

  return {
    status: "incomplete",
    draft,
    diagnostics,
  } satisfies CompilationState;
}
