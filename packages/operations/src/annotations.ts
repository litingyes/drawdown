import { type Annotation } from "@drawdown/core";

interface AnnotationHolder {
  annotations?: Annotation[];
}

/** Drop annotations whose target was removed, and prune an empty list. */
export function removeAnnotationsFor(
  document: AnnotationHolder,
  removedIds: ReadonlySet<string>,
) {
  if (!document.annotations) return;

  const kept = document.annotations.filter(
    (annotation) =>
      !annotation.targets.some((target) => removedIds.has(target.elementId)),
  );

  if (kept.length === 0) delete document.annotations;
  else document.annotations = kept;
}
