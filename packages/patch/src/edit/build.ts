import { type TextEdit } from "../edits.ts";
import { statementKey } from "../cst.ts";
import { containsNonElementStatement, groupBlock } from "../blocks.ts";
import { type DocumentDiff } from "../diff.ts";
import { type EditContext } from "./context.ts";
import { requireSite } from "./helpers.ts";
import { dedupeDeletions, setDeletion, setRewrite, sortEdits } from "./list.ts";
import { PatchVerificationFailure, UnsupportedPatch } from "../errors.ts";
import { chainSplitEdit, planChainSplits } from "./chains.ts";
import { collectChainSiblings, stabilizationIds } from "./identity.ts";
import {
  addInsertions,
  insertionEditsOf,
  type Insertion,
} from "./insertions.ts";
import { groupAnnotationEdits } from "./metadata.ts";
import {
  addMovedDeletions,
  addMovedInsertions,
  referenceEdits,
} from "./moves.ts";
import {
  deletionOf,
  elementEdit,
  groupLabelEdit,
  relationshipEdit,
} from "./rewrite.ts";

export function buildEdits(diff: DocumentDiff, ctx: EditContext) {
  const afterModel = ctx.after.models[ctx.modelId];

  if (!afterModel) {
    throw new UnsupportedPatch(`model \`${ctx.modelId}\` does not exist`);
  }

  const rewrites = new Map<string, TextEdit>();
  const labelEdits: TextEdit[] = [];
  const deletions = new Map<string, TextEdit>();
  const insertions = new Map<number, Insertion>();
  const chainSiblings = collectChainSiblings(ctx);
  const moved = new Set(ctx.moved.map((element) => element.id));

  const removedRelationshipIds = new Set(
    diff.removedRelationships.map((relationship) => relationship.id),
  );

  const { stabilize, chains: stabilizeChains } = stabilizationIds(diff, ctx);
  const splits = planChainSplits(diff, ctx, stabilizeChains);
  const splitKeys = new Set(splits.keys());

  for (const change of diff.updatedElements) {
    const element = change.after;

    if (moved.has(element.id)) continue;

    const location = ctx.compiled.locations.get(element.id);

    if (!location || location.kind !== "element") {
      throw new PatchVerificationFailure(
        `missing source location for element \`${element.id}\``,
      );
    }

    if (location.declarationKind === "implicit") {
      throw new UnsupportedPatch(
        `updating implicit element \`${element.id}\` is not supported yet`,
      );
    }

    const site = requireSite(ctx, location.statementSpan, element.id);

    if (element.type === "graph:group") {
      const edit = groupLabelEdit(element.id, element.name, location, site);

      if (edit) labelEdits.push(edit);

      continue;
    }

    setRewrite(
      rewrites,
      statementKey(site.node.span),
      elementEdit(element.id, location, site, ctx),
    );
  }

  for (const targetId of ctx.addedAnnotations.keys()) {
    if (moved.has(targetId)) continue;

    const element = afterModel.elements[targetId];

    if (!element || element.type === "graph:group") continue;

    const location = ctx.compiled.locations.get(targetId);

    if (!location) continue;

    if (location.kind !== "element") {
      throw new PatchVerificationFailure(
        `missing source location for element \`${targetId}\``,
      );
    }

    const site = requireSite(ctx, location.statementSpan, targetId);

    setRewrite(
      rewrites,
      statementKey(site.node.span),
      elementEdit(targetId, location, site, ctx),
    );
  }

  for (const change of diff.updatedRelationships) {
    const relationship = change.after;
    const location = ctx.compiled.locations.get(relationship.id);

    if (!location || location.kind !== "relationship") {
      throw new PatchVerificationFailure(
        `missing source location for relationship \`${relationship.id}\``,
      );
    }

    if (location.chain) {
      const span = location.statementSpan;

      if (span && splitKeys.has(statementKey(span))) continue;

      throw new UnsupportedPatch(
        `updating a member of chain \`${relationship.id}\` is not supported yet`,
      );
    }

    const site = requireSite(ctx, location.statementSpan, relationship.id);

    setRewrite(
      rewrites,
      statementKey(site.node.span),
      relationshipEdit(relationship, location, ctx),
    );
  }

  for (const id of stabilize) {
    const relationship = afterModel.relationships[id];

    if (!relationship) continue;

    const location = ctx.compiled.locations.get(id);

    if (!location || location.kind !== "relationship") {
      throw new PatchVerificationFailure(
        `missing source location for relationship \`${id}\``,
      );
    }

    if (location.chain) continue;

    const site = requireSite(ctx, location.statementSpan, id);

    if (rewrites.has(statementKey(site.node.span))) continue;

    setRewrite(
      rewrites,
      statementKey(site.node.span),
      relationshipEdit(relationship, location, ctx),
    );
  }

  for (const element of diff.removedElements) {
    const location = ctx.compiled.locations.get(element.id);

    if (!location || location.kind !== "element") {
      throw new PatchVerificationFailure(
        `missing source location for element \`${element.id}\``,
      );
    }

    if (location.declarationKind === "implicit") continue;

    const site = requireSite(ctx, location.statementSpan, element.id);

    if (location.declarationKind === "group") {
      const block = groupBlock(site.node);

      if (block && containsNonElementStatement(block)) {
        throw new UnsupportedPatch(
          `removing group \`${element.id}\` would delete a view/theme/import statement`,
        );
      }
    }

    setDeletion(deletions, statementKey(site.node.span), deletionOf(site));
  }

  for (const relationship of diff.removedRelationships) {
    const location = ctx.compiled.locations.get(relationship.id);

    if (!location || location.kind !== "relationship") {
      throw new PatchVerificationFailure(
        `missing source location for relationship \`${relationship.id}\``,
      );
    }

    if (location.chain) {
      const span = location.statementSpan;

      if (!span) {
        throw new PatchVerificationFailure(
          `chain \`${relationship.id}\` has no statement span`,
        );
      }

      const key = statementKey(span);

      if (splitKeys.has(key)) continue;

      const siblings = chainSiblings.get(key) ?? [];

      if (!siblings.every((id) => removedRelationshipIds.has(id))) {
        throw new UnsupportedPatch(
          `removing only part of chain \`${relationship.id}\` is not supported yet`,
        );
      }

      const site = requireSite(ctx, span, relationship.id);

      setDeletion(deletions, key, deletionOf(site));

      continue;
    }

    const site = requireSite(ctx, location.statementSpan, relationship.id);

    setDeletion(deletions, statementKey(site.node.span), deletionOf(site));
  }

  addMovedDeletions(ctx, deletions);

  for (const split of splits.values()) {
    setRewrite(rewrites, split.key, chainSplitEdit(split, ctx, stabilize));
  }

  const headerEdits = groupAnnotationEdits(ctx);

  addInsertions(diff, ctx, insertions);

  addMovedInsertions(ctx, insertions);

  const deletionEdits = dedupeDeletions([...deletions.values()]);
  const insertionEdits = insertionEditsOf(insertions, ctx.eol);
  const references = referenceEdits(ctx, moved, rewrites, deletions);

  return sortEdits([
    ...rewrites.values(),
    ...labelEdits,
    ...headerEdits,
    ...references,
    ...deletionEdits,
    ...insertionEdits,
  ]);
}
