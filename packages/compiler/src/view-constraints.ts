import { type Id, type SourceSpan } from "@drawdown/core";
import { type ViewDeclaration } from "@drawdown/language";
import { type SymbolEntry } from "./symbols.ts";

export type ViewPinSide = "start" | "end";

export interface ViewPinSpec {
  readonly id: Id;
  readonly side: ViewPinSide;
}

export interface ViewConstraintSpec {
  readonly align: readonly (readonly Id[])[];
  readonly order: readonly (readonly [Id, Id])[];
  readonly pin: readonly ViewPinSpec[];
}

type TargetResolver = (reference: string) => SymbolEntry | undefined;

type ContainerCheck = (entry: SymbolEntry) => boolean;

type InvalidReporter = (message: string, span: SourceSpan) => void;

export function collectConstraints(
  statement: ViewDeclaration,
  targetOf: TargetResolver,
  isContainer: ContainerCheck,
  reportInvalid: InvalidReporter,
) {
  const align = collectAlignments(
    statement,
    targetOf,
    isContainer,
    reportInvalid,
  );

  const order = collectOrders(statement, targetOf, isContainer, reportInvalid);

  const pin = collectPins(statement, targetOf, isContainer, reportInvalid);

  if (align.length === 0 && order.length === 0 && pin.length === 0) {
    return undefined;
  }

  return { align, order, pin } satisfies ViewConstraintSpec;
}

function constraintEntry(statement: ViewDeclaration, key: string) {
  return statement.properties.entries.findLast(
    (property) => property.key === key,
  );
}

function constraintTarget(
  reference: string,
  span: SourceSpan,
  targetOf: TargetResolver,
  isContainer: ContainerCheck,
  reportInvalid: InvalidReporter,
) {
  const target = targetOf(reference);

  if (target === undefined) {
    reportInvalid(`constraint target \`${reference}\` is not declared`, span);

    return { error: true };
  }

  if (target.kind !== "element") {
    reportInvalid(
      `constraint target \`${reference}\` is a relationship, not a node`,
      span,
    );

    return { error: true };
  }

  if (isContainer(target)) {
    reportInvalid(
      `constraint target \`${reference}\` is a container, not a node`,
      span,
    );

    return { error: true };
  }

  return { id: target.id };
}

function collectAlignments(
  statement: ViewDeclaration,
  targetOf: TargetResolver,
  isContainer: ContainerCheck,
  reportInvalid: InvalidReporter,
) {
  const entry = constraintEntry(statement, "align");

  if (entry === undefined) return [];

  if (!Array.isArray(entry.value)) {
    reportInvalid("view `align` must be an array of node groups", entry.span);

    return [];
  }

  const lookups = new Map<string, ReturnType<typeof constraintTarget>>();

  const resolve = (reference: string) => {
    const cached = lookups.get(reference);

    if (cached !== undefined) return cached;

    const lookup = constraintTarget(
      reference,
      entry.span,
      targetOf,
      isContainer,
      reportInvalid,
    );

    lookups.set(reference, lookup);

    return lookup;
  };

  const groups: Id[][] = [];
  const claimed = new Set<Id>();

  for (const item of entry.value) {
    if (!Array.isArray(item)) {
      reportInvalid(
        "each `align` group must be an array of node references",
        entry.span,
      );

      continue;
    }

    let reported = false;
    const members: Id[] = [];
    const seen = new Set<Id>();

    for (const reference of item) {
      if (typeof reference !== "string" || reference.length === 0) {
        reportInvalid(
          "each `align` member must be a node reference",
          entry.span,
        );

        reported = true;

        continue;
      }

      const lookup = resolve(reference);

      if ("error" in lookup) {
        reported = true;

        continue;
      }

      if (seen.has(lookup.id)) continue;

      seen.add(lookup.id);

      members.push(lookup.id);
    }

    if (members.length < 2) {
      if (!reported) {
        reportInvalid(
          "an `align` group needs at least two distinct nodes",
          entry.span,
        );
      }

      continue;
    }

    const fresh: Id[] = [];

    for (const id of members) {
      if (claimed.has(id)) {
        reportInvalid(
          `node \`${id}\` is already in another \`align\` group`,
          entry.span,
        );

        continue;
      }

      fresh.push(id);
    }

    if (fresh.length < 2) continue;

    for (const id of fresh) claimed.add(id);

    groups.push(fresh);
  }

  return groups;
}

function collectOrders(
  statement: ViewDeclaration,
  targetOf: TargetResolver,
  isContainer: ContainerCheck,
  reportInvalid: InvalidReporter,
) {
  const entry = constraintEntry(statement, "order");

  if (entry === undefined) return [];

  if (!Array.isArray(entry.value)) {
    reportInvalid("view `order` must be an array of node pairs", entry.span);

    return [];
  }

  const lookups = new Map<string, ReturnType<typeof constraintTarget>>();

  const resolve = (reference: string) => {
    const cached = lookups.get(reference);

    if (cached !== undefined) return cached;

    const lookup = constraintTarget(
      reference,
      entry.span,
      targetOf,
      isContainer,
      reportInvalid,
    );

    lookups.set(reference, lookup);

    return lookup;
  };

  const pairs: [Id, Id][] = [];
  const seen = new Set<string>();

  for (const item of entry.value) {
    if (!Array.isArray(item) || item.length !== 2) {
      reportInvalid(
        "each `order` item must be a pair of node references",
        entry.span,
      );

      continue;
    }

    const firstReference = item[0];
    const secondReference = item[1];

    if (
      typeof firstReference !== "string" ||
      typeof secondReference !== "string" ||
      firstReference.length === 0 ||
      secondReference.length === 0
    ) {
      reportInvalid(
        "each `order` item must be a pair of node references",
        entry.span,
      );

      continue;
    }

    const first = resolve(firstReference);

    const second = resolve(secondReference);

    if ("error" in first || "error" in second) continue;

    if (first.id === second.id) {
      reportInvalid(
        "view `order` cannot place a node before itself",
        entry.span,
      );

      continue;
    }

    const forward = `${first.id}\u0000${second.id}`;
    const backward = `${second.id}\u0000${first.id}`;

    if (seen.has(forward)) continue;

    if (seen.has(backward)) {
      reportInvalid(
        `view \`order\` declares both \`${first.id}\` before \`${second.id}\` and the reverse`,
        entry.span,
      );

      continue;
    }

    seen.add(forward);

    pairs.push([first.id, second.id]);
  }

  return pairs;
}

function collectPins(
  statement: ViewDeclaration,
  targetOf: TargetResolver,
  isContainer: ContainerCheck,
  reportInvalid: InvalidReporter,
) {
  const entry = constraintEntry(statement, "pin");

  if (entry === undefined) return [];

  if (!Array.isArray(entry.value)) {
    reportInvalid(
      "view `pin` must be an array of [node, start|end] pairs",
      entry.span,
    );

    return [];
  }

  const lookups = new Map<string, ReturnType<typeof constraintTarget>>();

  const resolve = (reference: string) => {
    const cached = lookups.get(reference);

    if (cached !== undefined) return cached;

    const lookup = constraintTarget(
      reference,
      entry.span,
      targetOf,
      isContainer,
      reportInvalid,
    );

    lookups.set(reference, lookup);

    return lookup;
  };

  const pins: ViewPinSpec[] = [];
  const seen = new Set<Id>();

  for (const item of entry.value) {
    if (!Array.isArray(item) || item.length !== 2) {
      reportInvalid(
        "each `pin` item must be a [node, start|end] pair",
        entry.span,
      );

      continue;
    }

    const reference = item[0];
    const side = item[1];

    if (typeof reference !== "string" || reference.length === 0) {
      reportInvalid("each `pin` item needs a node reference", entry.span);

      continue;
    }

    if (side !== "start" && side !== "end") {
      reportInvalid("`pin` side must be start or end", entry.span);

      continue;
    }

    const lookup = resolve(reference);

    if ("error" in lookup) continue;

    if (seen.has(lookup.id)) {
      reportInvalid(
        `node \`${lookup.id}\` is pinned more than once`,
        entry.span,
      );

      continue;
    }

    seen.add(lookup.id);

    pins.push({ id: lookup.id, side });
  }

  return pins;
}
