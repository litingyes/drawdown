import { DIAGNOSTIC_CODES, type SourceSpan } from "@drawdown/core";
import { BUILTIN_THEME_NAMES } from "./builtin.ts";
import {
  parseTheme,
  type DraftTheme,
  type ThemeCollectorOptions,
} from "./collector.ts";
import { type ThemeSource } from "./types.ts";
import { themeInvalid } from "./values.ts";

/**
 * Turn theme declarations into renderer-independent specs. The compiler maps
 * its AST into `ThemeSource`; this package never imports the parser.
 */
export function collectThemes(
  sources: readonly ThemeSource[],
  options: ThemeCollectorOptions,
) {
  const accepted: ThemeSource[] = [];
  const firstName = new Map<string, SourceSpan>();

  for (const source of sources) {
    if (source.name.length === 0) {
      themeInvalid(
        options,
        "theme name must be a non-empty string",
        source.span,
      );

      continue;
    }

    if (BUILTIN_THEME_NAMES.includes(source.name)) {
      options.report(
        "error",
        DIAGNOSTIC_CODES.duplicateTheme,
        `theme name \`${source.name}\` is reserved by a built-in theme`,
        source.span,
      );

      continue;
    }

    const first = firstName.get(source.name);

    if (first !== undefined) {
      options.report(
        "error",
        DIAGNOSTIC_CODES.duplicateTheme,
        `duplicate theme name \`${source.name}\``,
        source.span,
        { message: "first declared here", span: first },
      );

      continue;
    }

    firstName.set(source.name, source.span);

    accepted.push(source);
  }

  const drafts = accepted.map((source, index) =>
    parseTheme(source, `theme-${index + 1}`, options),
  );

  const byName = new Map(drafts.map((draft) => [draft.name, draft]));

  for (const draft of drafts) {
    if (BUILTIN_THEME_NAMES.includes(draft.base) || byName.has(draft.base)) {
      continue;
    }

    themeInvalid(
      options,
      `theme \`${draft.name}\` extends unknown theme \`${draft.base}\``,
      draft.span,
    );

    draft.base = "default";
  }

  breakCycles(drafts, byName, options);

  return drafts.map(toSpec);
}

function breakCycles(
  drafts: readonly DraftTheme[],
  byName: ReadonlyMap<string, DraftTheme>,
  options: ThemeCollectorOptions,
) {
  for (let pass = 0; pass <= drafts.length; pass += 1) {
    const cycle = findCycle(drafts, byName);

    if (cycle === undefined) return;

    const target = byName.get(cycle.closing);

    if (target === undefined) return;

    themeInvalid(
      options,
      `theme inheritance cycle: ${cycle.chain.join(" -> ")}`,
      target.span,
    );

    target.base = "default";
  }
}

function findCycle(
  drafts: readonly DraftTheme[],
  byName: ReadonlyMap<string, DraftTheme>,
) {
  for (const draft of drafts) {
    const chain: string[] = [draft.name];
    const seen = new Map<string, number>([[draft.name, 0]]);
    let current = draft.base;

    while (byName.has(current)) {
      const visited = seen.get(current);

      if (visited !== undefined) {
        return {
          chain: [...chain, current],
          closing: chain[chain.length - 1]!,
        };
      }

      seen.set(current, chain.length);

      chain.push(current);

      const next = byName.get(current);

      if (next === undefined) break;

      current = next.base;
    }
  }

  return undefined;
}

function toSpec(draft: DraftTheme) {
  return {
    id: draft.id,
    name: draft.name,
    base: draft.base,
    ...(draft.background === undefined ? {} : { background: draft.background }),
    ...(draft.fontFamily === undefined ? {} : { fontFamily: draft.fontFamily }),
    ...(draft.geometry === undefined ? {} : { geometry: draft.geometry }),
    types: draft.types,
    traits: draft.traits,
    ...(draft.edge === undefined ? {} : { edge: draft.edge }),
    ...(draft.group === undefined ? {} : { group: draft.group }),
  };
}
