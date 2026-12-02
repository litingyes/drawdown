import { type Id } from "@drawdown/core";
import { groupBlock } from "../blocks.ts";
import { statementKey } from "../cst.ts";
import { type TextEdit } from "../edits.ts";
import { PatchVerificationFailure, UnsupportedPatch } from "../errors.ts";
import { renderNode } from "../render/statements.ts";
import { INDENT, naturalId } from "../render/syntax.ts";
import { type EditContext } from "./context.ts";
import { pathOf, requireSite, withEol } from "./helpers.ts";
import { addChunk, type Insertion } from "./insertions.ts";
import { setDeletion } from "./list.ts";
import { metadataFor } from "./metadata.ts";
import { deletionOf } from "./rewrite.ts";

/**
 * A move is a declaration that leaves its block and reappears at the end of
 * another one. The statement is re-rendered with an explicit `id`, because the
 * scope-qualified alias at the new place would otherwise change identity.
 */
export function addMovedDeletions(
  ctx: EditContext,
  deletions: Map<string, TextEdit>,
) {
  for (const element of ctx.moved) {
    const location = ctx.compiled.locations.get(element.id);

    if (!location || location.kind !== "element") {
      throw new PatchVerificationFailure(
        `missing source location for element \`${element.id}\``,
      );
    }

    const site = requireSite(ctx, location.statementSpan, element.id);

    setDeletion(deletions, statementKey(site.node.span), deletionOf(site));
  }
}

export function addMovedInsertions(
  ctx: EditContext,
  insertions: Map<number, Insertion>,
) {
  const graphBlock = ctx.syntax.graphBlock;

  if (!graphBlock) {
    throw new PatchVerificationFailure("the graph has no block");
  }

  for (const element of ctx.moved) {
    const planned = ctx.plan.get(element.id);

    if (!planned) {
      throw new PatchVerificationFailure(
        `no alias was planned for \`${element.id}\``,
      );
    }

    const location = ctx.compiled.locations.get(element.id);

    if (!location || location.kind !== "element") {
      throw new PatchVerificationFailure(
        `missing source location for element \`${element.id}\``,
      );
    }

    const site = requireSite(ctx, location.statementSpan, element.id);
    const parentId = element.parent?.elementId;

    let block = graphBlock;
    let depth = 1;
    let closeIndent = "";

    if (parentId !== undefined) {
      const parentLocation = ctx.compiled.locations.get(parentId);

      if (
        !parentLocation ||
        parentLocation.kind !== "element" ||
        parentLocation.declarationKind !== "group"
      ) {
        throw new UnsupportedPatch(
          `parent \`${parentId}\` is not a declared group`,
        );
      }

      const parentSite = requireSite(
        ctx,
        parentLocation.statementSpan,
        parentId,
      );

      const body = groupBlock(parentSite.node);

      if (!body) {
        throw new PatchVerificationFailure(
          `group \`${parentId}\` has no block`,
        );
      }

      block = body;

      depth = parentLocation.scope.length + 2;

      closeIndent = INDENT.repeat(parentLocation.scope.length + 1);
    }

    const natural = naturalId(planned.scope, planned.alias);

    addChunk(
      insertions,
      block,
      closeIndent,
      withEol(
        renderNode(
          {
            alias: planned.alias,
            type: element.type,
            ...(element.name === undefined ? {} : { name: element.name }),
            traits: element.traits,
            metadata: metadataFor(element.id, ctx, site),
            properties: element.properties,
            ...(element.id === natural ? {} : { explicitId: element.id }),
            leadingComments: site.statement?.leadingComments ?? [],
          },
          depth,
        ),
        ctx.eol,
      ),
    );
  }
}

/**
 * References that resolve to a moved element must point at its new path, or
 * they would resolve to something else (or create an implicit node).
 */
export function referenceEdits(
  ctx: EditContext,
  moved: ReadonlySet<Id>,
  rewrites: ReadonlyMap<string, TextEdit>,
  deletions: ReadonlyMap<string, TextEdit>,
) {
  const edits: TextEdit[] = [];
  const removed = [...deletions.values()];

  for (const reference of ctx.compiled.references) {
    if (!moved.has(reference.targetId)) continue;

    const key = statementKey(reference.statementSpan);

    if (rewrites.has(key) || deletions.has(key)) continue;

    if (
      removed.some(
        (range) =>
          reference.span.start >= range.start &&
          reference.span.end <= range.end,
      )
    ) {
      continue;
    }

    const path = pathOf(reference.targetId, ctx);

    if (path === undefined) {
      throw new UnsupportedPatch(
        `cannot resolve the new path of \`${reference.targetId}\``,
      );
    }

    const current = ctx.compiled.source.text.slice(
      reference.span.start,
      reference.span.end,
    );

    if (current === path) continue;

    edits.push({
      start: reference.span.start,
      end: reference.span.end,
      newText: path,
    });
  }

  return edits;
}
