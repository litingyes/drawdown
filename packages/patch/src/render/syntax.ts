export const INDENT = "  ";

const RESERVED_WORDS: ReadonlySet<string> = new Set([
  "graph",
  "group",
  "view",
  "theme",
  "import",
  "with",
  "true",
  "false",
  "null",
]);

/** Whether `text` matches the lexer's identifier production. */
export function isIdentifier(text: string) {
  return /^[A-Za-z_][A-Za-z0-9_]*(?:-[A-Za-z0-9_]+)*$/.test(text);
}

/** Whether the lexer reserves this word, so it cannot be an alias. */
export function isReservedAlias(text: string) {
  return RESERVED_WORDS.has(text);
}

/** Turn an arbitrary object name into a safe, readable alias. */
export function toAlias(name: string) {
  const slug = name
    .replace(/[^A-Za-z0-9_]+/g, "-")
    .toLowerCase()
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");

  let alias = slug.length === 0 ? "element" : slug;

  if (/^[0-9]/.test(alias)) alias = `_${alias}`;

  if (!isIdentifier(alias) || RESERVED_WORDS.has(alias)) alias = `_${alias}`;

  return alias;
}

/**
 * Convert a canonical type/trait reference back to text syntax:
 * `graph:service` → `service`, `cloud:aws.lambda` → `cloud.aws.lambda`.
 * Returns undefined when no qualified name can express the reference.
 */
export function typeRefSyntax(ref: string) {
  const colon = ref.indexOf(":");

  if (colon <= 0) return undefined;

  const prefix = ref.slice(0, colon);
  const name = ref.slice(colon + 1);

  if (name.includes(":")) return undefined;

  const parts = name.split(".");

  if (!isIdentifier(prefix) || !parts.every((part) => isIdentifier(part))) {
    return undefined;
  }

  return prefix === "graph" ? name : `${prefix}.${name}`;
}

export function naturalId(scope: readonly string[], alias: string) {
  return [...scope, alias].join(".");
}
