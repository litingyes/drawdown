interface Version {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly prerelease: readonly (string | number)[];
}

interface PartialVersion {
  readonly major: number;
  readonly minor?: number;
  readonly patch?: number;
  readonly prerelease: readonly (string | number)[];
}

interface Comparator {
  readonly op: ">=" | ">" | "<=" | "<" | "=";
  readonly version: Version;
}

interface RangeGroup {
  readonly comparators: readonly Comparator[];
  readonly allowPrerelease: boolean;
}

const PARTIAL_VERSION =
  /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

function parsePrerelease(value: string | undefined) {
  if (value === undefined) return [];

  return value
    .split(".")
    .filter((part) => part.length > 0)
    .map((part) => (/^\d+$/.test(part) ? Number(part) : part));
}

function parsePartial(input: string) {
  const match = PARTIAL_VERSION.exec(input.trim());

  if (match === null) return undefined;

  return {
    major: Number(match[1]),
    ...(match[2] === undefined ? {} : { minor: Number(match[2]) }),
    ...(match[3] === undefined ? {} : { patch: Number(match[3]) }),
    prerelease: parsePrerelease(match[4]),
  };
}

function parseVersion(input: string) {
  const partial = parsePartial(input);

  if (
    partial === undefined ||
    partial.minor === undefined ||
    partial.patch === undefined
  ) {
    return undefined;
  }

  return {
    major: partial.major,
    minor: partial.minor,
    patch: partial.patch,
    prerelease: partial.prerelease,
  };
}

function toVersion(partial: PartialVersion) {
  return {
    major: partial.major,
    minor: partial.minor ?? 0,
    patch: partial.patch ?? 0,
    prerelease: partial.prerelease,
  };
}

function compareIdentifiers(left: string | number, right: string | number) {
  if (typeof left === "number" && typeof right === "number") {
    return left - right;
  }

  if (typeof left === "number") return -1;

  if (typeof right === "number") return 1;

  return left < right ? -1 : left > right ? 1 : 0;
}

function comparePrerelease(
  left: readonly (string | number)[],
  right: readonly (string | number)[],
) {
  if (left.length === 0 && right.length === 0) return 0;

  if (left.length === 0) return 1;

  if (right.length === 0) return -1;

  const length = Math.max(left.length, right.length);

  for (let index = 0; index < length; index += 1) {
    const a = left[index];
    const b = right[index];

    if (a === undefined) return -1;

    if (b === undefined) return 1;

    const compared = compareIdentifiers(a, b);

    if (compared !== 0) return compared;
  }

  return 0;
}

function compareVersions(left: Version, right: Version) {
  if (left.major !== right.major) return left.major - right.major;

  if (left.minor !== right.minor) return left.minor - right.minor;

  if (left.patch !== right.patch) return left.patch - right.patch;

  return comparePrerelease(left.prerelease, right.prerelease);
}

function nextMinor(partial: PartialVersion) {
  return partial.minor === undefined
    ? { major: partial.major + 1, minor: 0, patch: 0, prerelease: [] }
    : {
        major: partial.major,
        minor: partial.minor + 1,
        patch: 0,
        prerelease: [],
      };
}

function expandPartial(partial: PartialVersion) {
  if (partial.patch !== undefined) {
    return [{ op: "=" as const, version: toVersion(partial) }];
  }

  return [
    { op: ">=" as const, version: toVersion(partial) },
    { op: "<" as const, version: nextMinor(partial) },
  ];
}

function expandCaret(partial: PartialVersion) {
  const lower = toVersion(partial);
  let upper: Version;

  if (partial.major > 0) {
    upper = { major: partial.major + 1, minor: 0, patch: 0, prerelease: [] };
  } else if (partial.minor === undefined) {
    upper = { major: 1, minor: 0, patch: 0, prerelease: [] };
  } else if (partial.minor > 0) {
    upper = { major: 0, minor: partial.minor + 1, patch: 0, prerelease: [] };
  } else if (partial.patch === undefined) {
    upper = { major: 0, minor: 1, patch: 0, prerelease: [] };
  } else {
    upper = { major: 0, minor: 0, patch: partial.patch + 1, prerelease: [] };
  }

  return [
    { op: ">=" as const, version: lower },
    { op: "<" as const, version: upper },
  ];
}

function expandTilde(partial: PartialVersion) {
  const lower = toVersion(partial);

  return [
    { op: ">=" as const, version: lower },
    { op: "<" as const, version: nextMinor(partial) },
  ];
}

function comparatorFor(op: string, partial: PartialVersion) {
  if (op === "" || op === "=") return expandPartial(partial);

  if (op === ">=") {
    return [{ op: ">=" as const, version: toVersion(partial) }];
  }

  if (op === "<") {
    return [{ op: "<" as const, version: toVersion(partial) }];
  }

  if (op === "<=") {
    return [
      {
        op: "<" as const,
        version:
          partial.patch === undefined ? nextMinor(partial) : toVersion(partial),
      },
    ];
  }

  if (op === ">") {
    return [
      {
        op: ">=" as const,
        version:
          partial.patch === undefined ? nextMinor(partial) : toVersion(partial),
      },
    ];
  }

  return [];
}

function parseGroup(input: string) {
  const tokens = input.split(/\s+/).filter((token) => token.length > 0);

  if (tokens.length === 0) throw new RangeError("range group is empty");

  const comparators: Comparator[] = [];
  let allowPrerelease = false;

  for (const token of tokens) {
    if (token === "*" || token === "x" || token === "X") continue;

    const match = /^(\^|~|>=|<=|>|<|=)?(.+)$/.exec(token);

    if (match === null) {
      throw new RangeError(`invalid range token \`${token}\``);
    }

    const operator = match[1] ?? "";
    const partial = parsePartial(match[2] ?? "");

    if (partial === undefined) {
      throw new RangeError(`invalid range token \`${token}\``);
    }

    if (partial.prerelease.length > 0) allowPrerelease = true;

    const expanded =
      operator === "^"
        ? expandCaret(partial)
        : operator === "~"
          ? expandTilde(partial)
          : comparatorFor(operator, partial);

    for (const comparator of expanded) comparators.push(comparator);
  }

  return { comparators, allowPrerelease };
}

function parseRange(range: string) {
  const text = range.trim();

  if (text.length === 0) throw new RangeError("range is empty");

  return text.split("||").map((group) => parseGroup(group.trim()));
}

function satisfiesComparator(version: Version, comparator: Comparator) {
  const compared = compareVersions(version, comparator.version);

  switch (comparator.op) {
    case ">=":
      return compared >= 0;
    case ">":
      return compared > 0;
    case "<=":
      return compared <= 0;
    case "<":
      return compared < 0;
    case "=":
      return compared === 0;
    default:
      return false;
  }
}

function satisfiesGroup(version: Version, group: RangeGroup) {
  if (version.prerelease.length > 0 && !group.allowPrerelease) return false;

  return group.comparators.every((comparator) =>
    satisfiesComparator(version, comparator),
  );
}

/** Whether a range string is part of the supported documentation subset. */
export function isDrawdownRange(range: string) {
  try {
    parseRange(range);

    return true;
  } catch {
    return false;
  }
}

/**
 * Whether `version` satisfies `range`. Invalid ranges return false; callers
 * that need the distinction use `isDrawdownRange` first.
 */
export function satisfiesDrawdownRange(version: string, range: string) {
  const parsed = parseVersion(version);

  if (parsed === undefined) return false;

  try {
    return parseRange(range).some((group) => satisfiesGroup(parsed, group));
  } catch {
    return false;
  }
}
