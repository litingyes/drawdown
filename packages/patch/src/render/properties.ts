import { type Value } from "@drawdown/core";
import { isIdentifier } from "./syntax.ts";

/** Return a human-readable reason when a property map cannot be written as text. */
export function propertyProblem(properties: Readonly<Record<string, Value>>) {
  for (const [key, value] of Object.entries(properties)) {
    if (!isIdentifier(key)) {
      return `property key \`${key}\` is not a valid identifier`;
    }

    const problem = valueProblem(value, key);

    if (problem !== undefined) return problem;
  }

  return undefined;
}

const valueProblem: (value: Value, path: string) => string | undefined = (
  value,
  path,
) => {
  if (value === null) return undefined;

  const type = typeof value;

  if (type === "string" || type === "boolean") return undefined;

  if (type === "number") {
    return Number.isFinite(value) ? undefined : `\`${path}\` is not finite`;
  }

  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      const problem = valueProblem(item, `${path}[${index}]`);

      if (problem !== undefined) return problem;
    }

    return undefined;
  }

  if (type === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (!isIdentifier(key)) {
        return `object key \`${key}\` at \`${path}\` is not a valid identifier`;
      }

      const problem = valueProblem(item, `${path}.${key}`);

      if (problem !== undefined) return problem;
    }

    return undefined;
  }

  return `value at \`${path}\` is not a JSON value`;
};
