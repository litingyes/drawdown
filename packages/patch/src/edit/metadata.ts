import { type Id } from "@drawdown/core";
import { formatMeta, tokensOf } from "@drawdown/language";
import { type TextEdit } from "../edits.ts";
import { PatchVerificationFailure } from "../errors.ts";
import { metaClauseOf } from "../annotations.ts";
import { type StatementSite } from "../cst.ts";
import { type EditContext } from "./context.ts";
import { metadataOf, requireSite } from "./helpers.ts";

/**
 * The `@name(value)` clauses a rewritten statement must carry: keeps the ones
 * already written, then appends the annotations the batch added, in the order
 * the operation appended them.
 */
export function metadataFor(id: Id, ctx: EditContext, site?: StatementSite) {
  const existing = site ? metadataOf(site) : [];
  const added = ctx.addedAnnotations.get(id) ?? [];

  return [...existing, ...added.map((annotation) => metaClauseOf(annotation))];
}

/**
 * A group is never re-rendered (its body must survive), so new annotations are
 * inserted into its header, after the last token before the block.
 */
export function groupAnnotationEdits(ctx: EditContext) {
  const edits: TextEdit[] = [];

  for (const [targetId, annotations] of ctx.addedAnnotations) {
    const element = ctx.after.models[ctx.modelId]?.elements[targetId];

    if (element?.type !== "graph:group") continue;

    const location = ctx.compiled.locations.get(targetId);

    if (!location) continue;

    if (location.kind !== "element") {
      throw new PatchVerificationFailure(
        `missing source location for group \`${targetId}\``,
      );
    }

    const site = requireSite(ctx, location.statementSpan, targetId);
    const tokens = tokensOf(site.node);
    const brace = tokens.findIndex((token) => token.text === "{");
    const previous = brace > 0 ? tokens[brace - 1] : undefined;

    if (!previous) {
      throw new PatchVerificationFailure(`group \`${targetId}\` has no header`);
    }

    const text = annotations
      .map((annotation) => ` ${formatMeta(metaClauseOf(annotation))}`)
      .join("");

    edits.push({
      start: previous.span.end,
      end: previous.span.end,
      newText: text,
    });
  }

  return edits;
}
