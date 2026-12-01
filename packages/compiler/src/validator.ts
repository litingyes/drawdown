import {
  DIAGNOSTIC_CODES,
  draftToDocument,
  error,
  isResolvedReference,
  warning,
  type Diagnostic,
  type DraftDocument,
  type DraftElement,
  type DraftRelationship,
  type ElementRef,
  type Id,
  type SemanticDocument,
  type SourceSpan,
} from "@drawdown/core";
import { type CapabilityRegistry } from "@drawdown/schema";

export interface ValidateOptions {
  readonly strict: boolean;
  readonly registry: CapabilityRegistry;
  readonly path?: string;

  /** Source spans by element id, used to point diagnostics at the source. */
  readonly spans?: ReadonlyMap<Id, SourceSpan>;
}

export interface ValidateResult {
  readonly document: SemanticDocument | null;
  readonly diagnostics: readonly Diagnostic[];
}

export function validateDraft(draft: DraftDocument, options: ValidateOptions) {
  const diagnostics: Diagnostic[] = [];

  const report = (
    severity: "error" | "warning",
    code: Diagnostic["code"],
    message: string,
    elementId?: Id,
  ) => {
    const span = elementId ? options.spans?.get(elementId) : undefined;

    const input = {
      code,
      message,
      ...(span === undefined ? {} : { span }),
      ...(options.path === undefined ? {} : { path: options.path }),
    };

    diagnostics.push(severity === "error" ? error(input) : warning(input));
  };

  for (const model of Object.values(draft.models)) {
    const elements = model.elements;
    const relationships = model.relationships;

    const parentOf = new Map<Id, Id>();

    for (const element of Object.values(elements)) {
      const parent = element.parent;

      if (!parent) continue;

      if (!isResolvedReference(parent)) continue;

      const target = parent.target;
      const parentElement = elements[target.elementId];

      if (!parentElement) {
        report(
          "error",
          DIAGNOSTIC_CODES.unresolvedReference,
          `parent element \`${target.elementId}\` does not exist`,
          element.id,
        );

        continue;
      }

      if (
        !options.registry.capabilitiesOf(parentElement.type).has("container")
      ) {
        report(
          "warning",
          DIAGNOSTIC_CODES.notConnectable,
          `\`${parentElement.id}\` is not a container but is used as a parent`,
          element.id,
        );
      }

      parentOf.set(element.id, parentElement.id);
    }

    const reportedCycles = new Set<Id>();

    for (const id of parentOf.keys()) {
      const seen = new Set<Id>();
      let current: Id | undefined = id;

      while (current !== undefined) {
        if (seen.has(current)) {
          if (!reportedCycles.has(current)) {
            reportedCycles.add(current);

            report(
              "error",
              DIAGNOSTIC_CODES.containmentCycle,
              `containment cycle detected at \`${current}\``,
              current,
            );
          }

          break;
        }

        seen.add(current);

        current = parentOf.get(current);
      }
    }

    const seenIds = new Set<Id>();

    for (const id of [
      ...Object.keys(elements),
      ...Object.keys(relationships),
    ]) {
      if (seenIds.has(id)) {
        report(
          "error",
          DIAGNOSTIC_CODES.duplicateId,
          `duplicate id \`${id}\` across elements and relationships`,
        );
      }

      seenIds.add(id);
    }

    for (const relationship of Object.values(relationships)) {
      validateRelationship(relationship, elements, options.registry, report);
    }
  }

  return {
    document: draftToDocument(draft),
    diagnostics,
  };
}

function validateRelationship(
  relationship: DraftRelationship,
  elements: Readonly<Record<Id, DraftElement>>,
  registry: CapabilityRegistry,
  report: (
    severity: "error" | "warning",
    code: Diagnostic["code"],
    message: string,
    elementId?: Id,
  ) => void,
) {
  if (relationship.ends.length !== 2) {
    report(
      "error",
      DIAGNOSTIC_CODES.invalidRelationship,
      `relationship \`${relationship.id}\` must have exactly two ends`,
    );

    return;
  }

  for (const end of relationship.ends) {
    if (!isResolvedReference(end.ref)) continue;

    const target: ElementRef = end.ref.target;
    const element = elements[target.elementId];

    if (!element) {
      report(
        "error",
        DIAGNOSTIC_CODES.unresolvedReference,
        `relationship \`${relationship.id}\` points at missing element \`${target.elementId}\``,
      );

      continue;
    }

    if (!registry.capabilitiesOf(element.type).has("connectable")) {
      report(
        "warning",
        DIAGNOSTIC_CODES.notConnectable,
        `\`${element.id}\` is not connectable but is used in relationship \`${relationship.id}\``,
        element.id,
      );
    }
  }
}
