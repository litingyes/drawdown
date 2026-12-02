import {
  canonicalJson,
  type Annotation,
  type Id,
  type SemanticDocument,
} from "@drawdown/core";
import { type MetaClause } from "@drawdown/language";
import { UnsupportedPatch } from "./errors.ts";

export interface AnnotationSet {
  readonly all: readonly Annotation[];
  readonly byTarget: ReadonlyMap<Id, readonly Annotation[]>;
}

/**
 * Annotations carry a positional id in text (`~ann:<target>#<index>`), so a
 * projection can only tell new from existing by id. Operations never rewrite
 * an existing annotation, they append; a duplicate id is therefore ambiguous.
 */
export function collectAddedAnnotations(
  before: SemanticDocument,
  after: SemanticDocument,
) {
  const ids = new Set<Id>();

  for (const annotation of after.annotations ?? []) {
    if (ids.has(annotation.id)) {
      throw new UnsupportedPatch(
        `duplicate annotation id \`${annotation.id}\` cannot be distinguished in text`,
      );
    }

    ids.add(annotation.id);
  }

  const beforeIds = new Set((before.annotations ?? []).map(({ id }) => id));

  const all = (after.annotations ?? []).filter(
    (annotation) => !beforeIds.has(annotation.id),
  );

  const byTarget = new Map<Id, Annotation[]>();

  for (const annotation of all) {
    const targetId = singularTarget(annotation);

    if (targetId === undefined) continue;

    const existing = byTarget.get(targetId);

    if (existing) existing.push(annotation);
    else byTarget.set(targetId, [annotation]);
  }

  return { all, byTarget } satisfies AnnotationSet;
}

/** Annotations that disappeared without their target being removed. */
export function missingAnnotations(
  before: SemanticDocument,
  after: SemanticDocument,
) {
  const afterIds = new Set((after.annotations ?? []).map(({ id }) => id));

  return (before.annotations ?? []).filter(
    (annotation) => !afterIds.has(annotation.id),
  );
}

/** A `@name(value)` clause reproducing the annotation's motivation and text. */
export function metaClauseOf(annotation: Annotation) {
  return {
    name: annotation.motivation ?? "",
    value: annotation.body?.value ?? "",
    span: { start: 0, end: 0 },
  } satisfies MetaClause;
}

/**
 * Annotation ids and the order of the annotation array are decided by the text,
 * not by the operation batch: the compiler numbers clauses per statement and
 * walks statements in declaration order. Align the expected document with the
 * recompiled one, then let the normal revision check verify everything else.
 *
 * Returns undefined when the two documents carry different annotations.
 */
export function alignAnnotations(
  expected: SemanticDocument,
  actual: SemanticDocument,
) {
  const expectedList = expected.annotations ?? [];
  const actualList = actual.annotations ?? [];

  if (expectedList.length !== actualList.length) return undefined;

  const expectedGroups = groupByTarget(expectedList);
  const actualGroups = groupByTarget(actualList);

  if (expectedGroups.size !== actualGroups.size) return undefined;

  for (const [target, contents] of expectedGroups) {
    const other = actualGroups.get(target);

    if (
      other === undefined ||
      other.length !== contents.length ||
      other.some((content, index) => content !== contents[index])
    ) {
      return undefined;
    }
  }

  const aligned: SemanticDocument | undefined =
    actualList.length === 0
      ? expected
      : { ...expected, annotations: actualList };

  return aligned;
}

function groupByTarget(annotations: readonly Annotation[]) {
  const groups = new Map<string, string[]>();

  for (const annotation of annotations) {
    const key = annotation.targets
      .map((target) => `${target.modelId}/${target.elementId}`)
      .join(",");

    const content = canonicalJson({
      type: annotation.type,
      targets: annotation.targets,
      body: annotation.body,
      motivation: annotation.motivation,
    });

    const existing = groups.get(key);

    if (existing) existing.push(content);
    else groups.set(key, [content]);
  }

  return groups;
}

function singularTarget(annotation: Annotation) {
  return annotation.targets.length === 1
    ? annotation.targets[0]?.elementId
    : undefined;
}
