import { DIAGNOSTIC_CODES, type Diagnostic, type Value } from "@drawdown/core";
import { type CapabilityRegistry } from "@drawdown/schema";
import {
  collectThemes,
  type ThemeCollectorOptions,
  type ThemeSource,
} from "@drawdown/theme";

export interface ThemeEntry {
  readonly name: string;
  readonly path: string;
  readonly value: Record<string, Value>;
}

function isRecord(input: unknown): input is Record<string, Value> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

export function readTheme(
  input: unknown,
  path: string,
  diagnostics: Diagnostic[],
) {
  if (!isRecord(input)) {
    diagnostics.push({
      code: DIAGNOSTIC_CODES.extensionInvalid,
      severity: "error",
      message: "theme file must be a JSON object",
      path,
    });

    return undefined;
  }

  return input;
}

/**
 * Reuse the document theme collector so extension themes follow the same
 * paint, geometry, inheritance and diagnostics rules as a `theme` block.
 * Spans are synthetic and only carry a source index so each diagnostic can be
 * attributed to its file.
 */
export function collectExtensionThemes(
  entries: readonly ThemeEntry[],
  registry: CapabilityRegistry,
  diagnostics: Diagnostic[],
) {
  if (entries.length === 0) return [];

  const paths = new Map<number, string>();
  let nextSpan = 0;

  const sources: ThemeSource[] = entries.map((entry) => {
    const start = nextSpan;

    nextSpan += 1;

    paths.set(start, entry.path);

    const span = { start, end: start };

    return {
      name: entry.name,
      span,
      properties: Object.entries(entry.value).map(([key, value]) => ({
        key,
        value,
        span,
      })),
    };
  });

  const reporter: ThemeCollectorOptions = {
    strict: false,
    registry,
    report(severity, code, message, span, related) {
      const path = paths.get(span.start);

      diagnostics.push({
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
        ...(related === undefined
          ? {}
          : { related: [{ message: related.message }] }),
      });
    },
  };

  return collectThemes(sources, reporter);
}
