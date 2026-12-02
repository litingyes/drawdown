import { type Value } from "@drawdown/core";
import { type PropertyBlock } from "@drawdown/language";

/** Turn a property block into the plain record the IR stores. */
export function propertyRecord(block: PropertyBlock | undefined) {
  const result: Record<string, Value> = {};

  if (!block) return result;

  for (const entry of block.entries) result[entry.key] = entry.value;

  return result;
}
