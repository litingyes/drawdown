import { type Id } from "@drawdown/core";
import { statementKey } from "../cst.ts";
import { type DocumentDiff } from "../diff.ts";
import { type EditContext } from "./context.ts";

/**
 * Anonymous relationship ids are positional (`~e:a->b`, `~e:a->b#1`).
 * When a counting relationship is removed or rewritten, later siblings with
 * the same base would renumber; materialize their ids so identity survives.
 *
 * A chain link cannot carry an id in place, so its statement must be split
 * instead; the returned keys tell the edit builder which chains to rewrite.
 */
export function stabilizationIds(diff: DocumentDiff, ctx: EditContext) {
  const afterModel = ctx.after.models[ctx.modelId];

  if (!afterModel)
    return { stabilize: new Set<Id>(), chains: new Set<string>() };

  const minimum = new Map<string, number>();

  const note = (
    location:
      | { readonly anonymous?: { base: string; index: number } }
      | undefined,
  ) => {
    if (!location?.anonymous) return;

    const current = minimum.get(location.anonymous.base);

    if (current === undefined || location.anonymous.index < current) {
      minimum.set(location.anonymous.base, location.anonymous.index);
    }
  };

  for (const relationship of diff.removedRelationships) {
    note(ctx.compiled.locations.get(relationship.id));
  }

  for (const change of diff.updatedRelationships) {
    note(ctx.compiled.locations.get(change.after.id));
  }

  const stabilize = new Set<Id>();
  const chains = new Set<string>();

  if (minimum.size === 0) return { stabilize, chains };

  for (const relationship of Object.values(afterModel.relationships)) {
    const location = ctx.compiled.locations.get(relationship.id);

    if (!location?.anonymous) continue;

    const threshold = minimum.get(location.anonymous.base);

    if (
      threshold === undefined ||
      location.anonymous.index <= threshold ||
      location.explicitId !== undefined
    ) {
      continue;
    }

    stabilize.add(relationship.id);

    if (location.chain && location.statementSpan) {
      chains.add(statementKey(location.statementSpan));
    }
  }

  return { stabilize, chains };
}

export function collectChainSiblings(ctx: EditContext) {
  const siblings = new Map<string, Id[]>();

  for (const location of ctx.compiled.locations.values()) {
    if (location.kind !== "relationship" || !location.statementSpan) continue;

    const key = statementKey(location.statementSpan);
    const ids = siblings.get(key);

    if (ids) ids.push(location.id);
    else siblings.set(key, [location.id]);
  }

  return siblings;
}
