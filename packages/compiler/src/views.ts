import {
  DIAGNOSTIC_CODES,
  type DiagnosticCode,
  type Id,
  type SourceSpan,
  type Value,
  type ValueObject,
} from "@drawdown/core";
import { type ViewDeclaration } from "@drawdown/language";
import { canonicalizeTypeRef, type CapabilityRegistry } from "@drawdown/schema";
import { type Scope, type SymbolEntry } from "./symbols.ts";
import {
  collectConstraints,
  type ViewConstraintSpec,
} from "./view-constraints.ts";

export type ViewSelectorKind = "type" | "trait" | "id" | "group";

export interface ViewSelector {
  readonly kind: ViewSelectorKind;
  readonly value: string;
}

export interface ViewGroupSpec {
  readonly name: string;
  readonly members: readonly Id[];
}

export interface ViewSpec {
  readonly id: string;
  readonly name: string;
  readonly options: Readonly<Record<string, Value>>;
  readonly include?: readonly ViewSelector[];
  readonly exclude?: readonly ViewSelector[];
  readonly groups?: readonly ViewGroupSpec[];
  readonly constraints?: ViewConstraintSpec;
}

export interface ViewCollectorOptions {
  readonly strict: boolean;
  readonly registry: CapabilityRegistry;
  readonly entries: readonly SymbolEntry[];
  readonly report: (
    severity: "error" | "warning" | "info",
    code: DiagnosticCode,
    message: string,
    span: SourceSpan,
    related?: { message: string; span?: SourceSpan },
  ) => void;
}

const DIRECTIONS = new Set(["right", "left", "up", "down"]);

const VIEW_OPTIONS = new Set([
  "direction",
  "include",
  "exclude",
  "groups",
  "align",
  "order",
  "pin",
]);

export function collectViews(
  pending: readonly {
    readonly statement: ViewDeclaration;
    readonly scope: Scope;
  }[],
  options: ViewCollectorOptions,
) {
  const views: ViewSpec[] = [];
  const names = new Map<string, SourceSpan>();

  for (const { statement, scope } of pending) {
    collectView(statement, scope, options, names, views);
  }

  return views;
}

function collectView(
  statement: ViewDeclaration,
  scope: Scope,
  options: ViewCollectorOptions,
  names: Map<string, SourceSpan>,
  views: ViewSpec[],
) {
  const first = names.get(statement.name);

  if (first !== undefined) {
    options.report(
      "error",
      DIAGNOSTIC_CODES.duplicateView,
      `duplicate view name \`${statement.name}\``,
      statement.span,
      { message: "first declared here", span: first },
    );

    return;
  }

  names.set(statement.name, statement.span);

  const raw: Record<string, Value> = {};

  for (const entry of statement.properties.entries) {
    raw[entry.key] = entry.value;
  }

  for (const key of Object.keys(raw)) {
    if (!VIEW_OPTIONS.has(key)) {
      options.report(
        "warning",
        DIAGNOSTIC_CODES.unsupportedViewOption,
        `view option \`${key}\` is not supported and will be ignored`,
        statement.span,
      );
    }
  }

  const direction = raw["direction"];

  if (
    direction !== undefined &&
    (typeof direction !== "string" || !DIRECTIONS.has(direction))
  ) {
    options.report(
      "warning",
      DIAGNOSTIC_CODES.unsupportedViewOption,
      "view direction must be one of: right, left, up, down",
      statement.span,
    );
  }

  const include = collectSelectors(statement, "include", scope, options);
  const exclude = collectSelectors(statement, "exclude", scope, options);
  const groups = collectViewGroups(statement, scope, options);

  const constraints = collectConstraints(
    statement,
    (reference) => findViewTarget(reference, scope, options.entries),
    (entry) =>
      entry.typeRef !== undefined &&
      options.registry.capabilitiesOf(entry.typeRef).has("container"),
    (message, span) => reportViewInvalid(options, message, span),
  );

  views.push({
    id: `view-${views.length + 1}`,
    name: statement.name,
    options: raw,
    ...(include === undefined ? {} : { include }),
    ...(exclude === undefined ? {} : { exclude }),
    ...(groups === undefined ? {} : { groups }),
    ...(constraints === undefined ? {} : { constraints }),
  });
}

function collectSelectors(
  statement: ViewDeclaration,
  key: "include" | "exclude",
  scope: Scope,
  options: ViewCollectorOptions,
) {
  const entry = statement.properties.entries.find(
    (property) => property.key === key,
  );

  if (entry === undefined) return undefined;

  if (!Array.isArray(entry.value)) {
    reportViewInvalid(
      options,
      `view \`${key}\` must be an array of selector objects`,
      entry.span,
    );

    return [];
  }

  const selectors: ViewSelector[] = [];

  for (const item of entry.value) {
    const selector = selectorOf(item, entry.span, scope, options);

    if (selector !== undefined) selectors.push(selector);
  }

  return selectors;
}

function selectorOf(
  item: Value,
  span: SourceSpan,
  scope: Scope,
  options: ViewCollectorOptions,
) {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    reportViewInvalid(options, "view selector must be an object", span);

    return undefined;
  }

  const keys = Object.keys(item);

  if (keys.length !== 1) {
    reportViewInvalid(
      options,
      "view selector must have exactly one of: type, trait, id, group",
      span,
    );

    return undefined;
  }

  const key = keys[0]!;
  const value = propertyOf(item, key);

  if (typeof value !== "string" || value.length === 0) {
    reportViewInvalid(
      options,
      "view selector value must be a non-empty string",
      span,
    );

    return undefined;
  }

  switch (key) {
    case "type": {
      const selector: ViewSelector = {
        kind: "type",
        value: typeOf(value, span, options),
      };

      return selector;
    }
    case "trait": {
      const selector: ViewSelector = {
        kind: "trait",
        value: traitOf(value, span, options),
      };

      return selector;
    }
    case "id":
    case "group": {
      const target = findViewTarget(value, scope, options.entries);

      if (target === undefined) {
        reportViewInvalid(
          options,
          `view selector target \`${value}\` is not declared`,
          span,
        );

        return undefined;
      }

      const selector: ViewSelector = { kind: key, value: target.id };

      return selector;
    }
    default:
      reportViewInvalid(
        options,
        `view selector \`${key}\` is not supported; use type, trait, id or group`,
        span,
      );

      return undefined;
  }
}

function findViewTarget(
  raw: string,
  scope: Scope,
  entries: readonly SymbolEntry[],
) {
  const lookup = scope.lookup(raw.split("."));

  if (lookup !== undefined) return lookup;

  return entries.find(
    (entry) => entry.id === raw || entry.qualifiedName === raw,
  );
}

function collectViewGroups(
  statement: ViewDeclaration,
  scope: Scope,
  options: ViewCollectorOptions,
) {
  const entry = statement.properties.entries.find(
    (property) => property.key === "groups",
  );

  if (entry === undefined) return undefined;

  if (!Array.isArray(entry.value)) {
    reportViewInvalid(
      options,
      "view `groups` must be an array of group objects",
      entry.span,
    );

    return [];
  }

  const groups: ViewGroupSpec[] = [];
  const names = new Set<string>();
  const claimed = new Map<Id, string>();

  for (const item of entry.value) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      reportViewInvalid(
        options,
        "each view group must be an object",
        entry.span,
      );

      continue;
    }

    const name = propertyOf(item, "name");
    const members = propertyOf(item, "members");

    if (typeof name !== "string" || name.length === 0) {
      reportViewInvalid(
        options,
        "each view group needs a non-empty `name`",
        entry.span,
      );

      continue;
    }

    if (names.has(name)) {
      reportViewInvalid(
        options,
        `duplicate view group name \`${name}\``,
        entry.span,
      );

      continue;
    }

    if (!Array.isArray(members)) {
      reportViewInvalid(
        options,
        `view group \`${name}\` needs a \`members\` array`,
        entry.span,
      );

      continue;
    }

    names.add(name);

    const ids: Id[] = [];
    const seen = new Set<Id>();

    for (const member of members) {
      if (typeof member !== "string" || member.length === 0) {
        reportViewInvalid(
          options,
          `view group \`${name}\` has an invalid member`,
          entry.span,
        );

        continue;
      }

      const target = findViewTarget(member, scope, options.entries);

      if (target === undefined) {
        reportViewInvalid(
          options,
          `view group member \`${member}\` is not declared`,
          entry.span,
        );

        continue;
      }

      if (target.kind !== "element") {
        reportViewInvalid(
          options,
          `view group member \`${member}\` is a relationship`,
          entry.span,
        );

        continue;
      }

      if (seen.has(target.id)) {
        reportViewInvalid(
          options,
          `view group \`${name}\` repeats member \`${member}\``,
          entry.span,
        );

        continue;
      }

      seen.add(target.id);

      const previous = claimed.get(target.id);

      if (previous !== undefined) {
        reportViewInvalid(
          options,
          `element \`${member}\` is already in view group \`${previous}\``,
          entry.span,
        );
      } else {
        claimed.set(target.id, name);
      }

      ids.push(target.id);
    }

    groups.push({ name, members: ids });
  }

  return groups;
}

function typeOf(raw: string, span: SourceSpan, options: ViewCollectorOptions) {
  const canonical = canonicalizeTypeRef(raw);

  if (!options.registry.resolveType(canonical)) {
    options.report(
      options.strict ? "error" : "warning",
      DIAGNOSTIC_CODES.unknownType,
      `unknown type \`${canonical}\``,
      span,
    );
  }

  return canonical;
}

function traitOf(raw: string, span: SourceSpan, options: ViewCollectorOptions) {
  const canonical = canonicalizeTypeRef(raw);

  if (!options.registry.resolveTrait(canonical)) {
    options.report(
      options.strict ? "error" : "warning",
      DIAGNOSTIC_CODES.unknownTrait,
      `unknown trait \`${canonical}\``,
      span,
    );
  }

  return canonical;
}

function reportViewInvalid(
  options: ViewCollectorOptions,
  message: string,
  span: SourceSpan,
) {
  options.report(
    options.strict ? "error" : "warning",
    DIAGNOSTIC_CODES.viewInvalid,
    message,
    span,
  );
}

function isValueObject(value: Value): value is ValueObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function propertyOf(value: Value, key: string) {
  return isValueObject(value) ? value[key] : undefined;
}
