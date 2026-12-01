/**
 * JSON-like property values.
 *
 * V1 deliberately has no expression language: a property value is data, not
 * code. The same value type is used by the parser, the IR and the renderer.
 */
export type Value =
  | string
  | number
  | boolean
  | null
  | readonly Value[]
  | ValueObject;

export interface ValueObject {
  readonly [key: string]: Value;
}

export function isValue(input: unknown): input is Value {
  if (input === null) return true;

  const type = typeof input;

  if (type === "string" || type === "boolean") return true;

  if (type === "number") return Number.isFinite(input);

  if (Array.isArray(input)) return input.every((item) => isValue(item));

  if (input !== null && typeof input === "object") {
    return Object.values(input).every((item) => isValue(item));
  }

  return false;
}

export function cloneValue(value: Value): Value {
  if (Array.isArray(value)) return value.map((item) => cloneValue(item));

  if (value !== null && typeof value === "object") {
    const result: Record<string, Value> = {};

    for (const [key, item] of Object.entries(value))
      result[key] = cloneValue(item);

    return result;
  }

  return value;
}

/**
 * Deterministic JSON used for revision hashes and golden comparisons.
 * Object keys are sorted, so property insertion order never matters.
 */
export function canonicalJson(value: unknown) {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => sortValue(item));

  if (value !== null && typeof value === "object") {
    const result: Record<string, unknown> = {};

    for (const key of Object.keys(value).toSorted()) {
      result[key] = sortValue(Reflect.get(value, key));
    }

    return result;
  }

  return value;
}

/** Compact human-readable rendering for diagnostics and annotations. */
export function valueToString(value: Value) {
  if (typeof value === "string") return value;

  return canonicalJson(value);
}
