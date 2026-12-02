import { type Diagnostic, type Id, type SourceSpan } from "@drawdown/core";
import { type TextChange } from "@drawdown/language";
import {
  sessionSyntax,
  type SessionSnapshot,
  type UnitSnapshot,
} from "./syntax.ts";
import { type ReferenceLocation, type SourceLocation } from "../source-map.ts";

function canRemapSpans(
  snapshot: SessionSnapshot,
  change: TextChange,
  includeDiagnostics: boolean,
  strict = false,
) {
  const check = strict ? safeStrict : safe;

  for (const location of snapshot.locations.values()) {
    if (!check(location.span, change)) return false;

    if (location.statementSpan !== undefined) {
      if (!check(location.statementSpan, change)) return false;
    }
  }

  for (const reference of snapshot.references) {
    if (!check(reference.span, change)) return false;

    if (!check(reference.statementSpan, change)) return false;
  }

  for (const span of snapshot.spanById.values()) {
    if (!check(span, change)) return false;
  }

  if (!includeDiagnostics) return true;

  for (const diagnostic of [
    ...snapshot.resolvedDiagnostics,
    ...snapshot.validatedDiagnostics,
  ]) {
    if (diagnostic.span !== undefined && !check(diagnostic.span, change)) {
      return false;
    }

    for (const related of diagnostic.related ?? []) {
      if (related.span !== undefined && !check(related.span, change)) {
        return false;
      }
    }
  }

  return true;
}

function safe(span: SourceSpan, change: TextChange) {
  if (change.start === change.end) return true;

  if (span.end <= change.start) return true;

  if (span.start >= change.end) return true;

  return span.start <= change.start && span.end >= change.end;
}

function safeStrict(span: SourceSpan, change: TextChange) {
  if (change.start === change.end) {
    if (span.start === span.end) return span.start !== change.start;

    return (
      span.end < change.start ||
      span.start > change.start ||
      (span.start < change.start && span.end > change.start)
    );
  }

  if (span.end < change.start) return true;

  if (span.start > change.end) return true;

  return span.start <= change.start && span.end >= change.end;
}

function mapSpan(span: SourceSpan, change: TextChange) {
  if (change.start === change.end) {
    if (span.start === span.end) {
      const offset =
        span.start < change.start
          ? span.start
          : span.start + change.newText.length;

      return { start: offset, end: offset };
    }

    return {
      start:
        span.start < change.start
          ? span.start
          : span.start + change.newText.length,
      end:
        span.end <= change.start ? span.end : span.end + change.newText.length,
    };
  }

  const delta = change.newText.length - (change.end - change.start);

  return {
    start: mapReplacementOffset(span.start, change, delta),
    end: mapReplacementOffset(span.end, change, delta),
  };
}

function mapReplacementOffset(
  offset: number,
  change: TextChange,
  delta: number,
) {
  if (offset <= change.start) return offset;

  if (offset >= change.end) return offset + delta;

  return change.start + Math.min(offset - change.start, change.newText.length);
}

function remapLocations(
  previous: SessionSnapshot,
  nextUnits: ReadonlyMap<string, UnitSnapshot>,
  changed: ReadonlySet<string>,
  change: TextChange,
) {
  const pathBySpan = pathByStatementSpan(previous.units);
  const result = new Map<Id, SourceLocation>();

  for (const [id, location] of previous.locations) {
    const path =
      location.statementSpan === undefined
        ? undefined
        : pathBySpan.get(sessionSyntax.spanKey(location.statementSpan));

    const unit = path === undefined ? undefined : nextUnits.get(path);

    if (path !== undefined && changed.has(path) && unit !== undefined) {
      result.set(id, {
        ...location,
        span: unit.statement.span,
        statementSpan: unit.statement.span,
      });

      continue;
    }

    result.set(id, {
      ...location,
      span: mapSpan(location.span, change),
      ...(location.statementSpan === undefined
        ? {}
        : { statementSpan: mapSpan(location.statementSpan, change) }),
    });
  }

  return result;
}

function remapReferences(
  previous: SessionSnapshot,
  nextUnits: ReadonlyMap<string, UnitSnapshot>,
  changed: ReadonlySet<string>,
  change: TextChange,
) {
  const pathBySpan = pathByStatementSpan(previous.units);

  return previous.references.map((reference) => {
    const path = pathBySpan.get(sessionSyntax.spanKey(reference.statementSpan));
    const unit = path === undefined ? undefined : nextUnits.get(path);
    const span = mapSpan(reference.span, change);

    if (path !== undefined && changed.has(path) && unit !== undefined) {
      return { ...reference, span, statementSpan: unit.statement.span };
    }

    return {
      ...reference,
      span,
      statementSpan: mapSpan(reference.statementSpan, change),
    };
  });
}

function remapSpanById(
  previous: SessionSnapshot,
  nextUnits: ReadonlyMap<string, UnitSnapshot>,
  changed: ReadonlySet<string>,
  change: TextChange,
) {
  const result = mapSpanById(previous.spanById, change);

  for (const path of changed) {
    const unit = nextUnits.get(path);

    if (unit === undefined) continue;

    const elementId = previous.ids.elementIds.get(path);

    if (elementId !== undefined) result.set(elementId, unit.statement.span);

    for (const id of previous.ids.relationshipIds.get(path) ?? []) {
      result.set(id, unit.statement.span);
    }
  }

  return result;
}

function pathByStatementSpan(units: ReadonlyMap<string, UnitSnapshot>) {
  const result = new Map<string, string>();

  for (const unit of units.values()) {
    result.set(sessionSyntax.spanKey(unit.statement.span), unit.path);
  }

  return result;
}

function mapLocations(
  locations: ReadonlyMap<Id, SourceLocation>,
  change: TextChange,
) {
  const result = new Map<Id, SourceLocation>();

  for (const [id, location] of locations) {
    result.set(id, {
      ...location,
      span: mapSpan(location.span, change),
      ...(location.statementSpan === undefined
        ? {}
        : { statementSpan: mapSpan(location.statementSpan, change) }),
    });
  }

  return result;
}

function mapReferences(
  references: readonly ReferenceLocation[],
  change: TextChange,
) {
  return references.map((reference) => ({
    ...reference,
    span: mapSpan(reference.span, change),
    statementSpan: mapSpan(reference.statementSpan, change),
  }));
}

function mapSpanById(spans: ReadonlyMap<Id, SourceSpan>, change: TextChange) {
  const result = new Map<Id, SourceSpan>();

  for (const [id, span] of spans) result.set(id, mapSpan(span, change));

  return result;
}

function mapDiagnostic(diagnostic: Diagnostic, change: TextChange) {
  return {
    ...diagnostic,
    ...(diagnostic.span === undefined
      ? {}
      : { span: mapSpan(diagnostic.span, change) }),
    ...(diagnostic.related === undefined
      ? {}
      : {
          related: diagnostic.related.map((related) =>
            related.span === undefined
              ? related
              : { ...related, span: mapSpan(related.span, change) },
          ),
        }),
  };
}

export const sessionMapping = {
  canRemapSpans,
  mapDiagnostic,
  mapLocations,
  mapReferences,
  mapSpanById,
  remapLocations,
  remapReferences,
  remapSpanById,
};
