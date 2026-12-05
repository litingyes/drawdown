export interface ParsedArgs {
  readonly command: string | null;
  readonly positionals: readonly string[];
  readonly flags: ReadonlyMap<string, string | boolean>;
  readonly multiFlags: ReadonlyMap<string, readonly string[]>;
  readonly errors: readonly string[];
}

const VALUE_FLAGS = new Set([
  "-o",
  "--out",
  "--theme",
  "--view",
  "--document-id",
  "--ops",
  "--base-revision",
  "--extension",
  "--icon-pack",
]);

const REPEATABLE_VALUE_FLAGS = new Set(["--extension", "--icon-pack"]);

export function parseArgs(argv: readonly string[]) {
  const positionals: string[] = [];
  const flags = new Map<string, string | boolean>();
  const multiFlags = new Map<string, string[]>();
  const errors: string[] = [];
  let index = 0;
  let stopFlags = false;

  while (index < argv.length) {
    const argument = argv[index]!;

    if (stopFlags || !argument.startsWith("-") || argument === "-") {
      positionals.push(argument);

      index += 1;

      continue;
    }

    if (argument === "--") {
      stopFlags = true;

      index += 1;

      continue;
    }

    const equals = argument.indexOf("=");
    const name = equals >= 0 ? argument.slice(0, equals) : argument;

    if (VALUE_FLAGS.has(name)) {
      const value = equals >= 0 ? argument.slice(equals + 1) : argv[index + 1];

      if (value === undefined) {
        errors.push(`missing value for ${name}`);

        index += 1;

        continue;
      }

      flags.set(name, value);

      if (REPEATABLE_VALUE_FLAGS.has(name)) {
        const values = multiFlags.get(name) ?? [];

        values.push(value);

        multiFlags.set(name, values);
      }

      index += equals >= 0 ? 1 : 2;

      continue;
    }

    flags.set(name, true);

    index += 1;
  }

  return {
    command: positionals[0] ?? null,
    positionals: positionals.slice(1),
    flags,
    multiFlags,
    errors,
  };
}

export function hasFlag(args: ParsedArgs, ...names: readonly string[]) {
  return names.some((name) => args.flags.get(name) === true);
}

export function flagValue(args: ParsedArgs, ...names: readonly string[]) {
  for (const name of names) {
    const value = args.flags.get(name);

    if (typeof value === "string") return value;
  }

  return undefined;
}

export function flagValues(args: ParsedArgs, ...names: readonly string[]) {
  const values: string[] = [];

  for (const name of names) {
    const repeated = args.multiFlags.get(name);

    if (repeated !== undefined) {
      values.push(...repeated);

      continue;
    }

    const value = args.flags.get(name);

    if (typeof value === "string") values.push(value);
  }

  return values;
}
