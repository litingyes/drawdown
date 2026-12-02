import { type Element, type Relationship } from "@drawdown/core";
import {
  formatStatement,
  type CstNode,
  type Statement,
} from "@drawdown/language";
import { closingBraceOf, groupBlock } from "../blocks.ts";
import { type DocumentDiff } from "../diff.ts";
import { type EditContext } from "./context.ts";
import { pathOf, requireSite, withEol } from "./helpers.ts";
import { PatchVerificationFailure, UnsupportedPatch } from "../errors.ts";
import { operatorForRelationship } from "../render/relationship.ts";
import {
  groupStatement,
  nodeStatement,
  renderEdge,
} from "../render/statements.ts";
import { INDENT, naturalId } from "../render/syntax.ts";
import { metadataFor } from "./metadata.ts";

export interface Insertion {
  readonly anchor: number;
  readonly hasNewline: boolean;
  readonly closeIndent: string;
  readonly chunks: string[];
}

export function addInsertions(
  diff: DocumentDiff,
  ctx: EditContext,
  insertions: Map<number, Insertion>,
) {
  const graphBlock = ctx.syntax.graphBlock;

  if (!graphBlock) {
    throw new PatchVerificationFailure("the graph has no block");
  }

  const added = new Set(diff.addedElements.map((element) => element.id));

  for (const element of diff.addedElements) {
    const parentId = element.parent?.elementId;

    if (parentId !== undefined && added.has(parentId)) continue;

    if (parentId === undefined) {
      addChunk(
        insertions,
        graphBlock,
        "",
        withEol(
          formatStatement(addedElementStatement(element, diff, ctx), 1).join(
            "\n",
          ),
          ctx.eol,
        ),
      );

      continue;
    }

    const location = ctx.compiled.locations.get(parentId);

    if (
      !location ||
      location.kind !== "element" ||
      location.declarationKind !== "group"
    ) {
      throw new UnsupportedPatch(`parent \`${parentId}\` is not a group`);
    }

    const site = requireSite(ctx, location.statementSpan, parentId);
    const block = groupBlock(site.node);

    if (!block) {
      throw new PatchVerificationFailure(`group \`${parentId}\` has no block`);
    }

    addChunk(
      insertions,
      block,
      INDENT.repeat(location.scope.length + 1),
      withEol(
        formatStatement(
          addedElementStatement(element, diff, ctx),
          location.scope.length + 2,
        ).join("\n"),
        ctx.eol,
      ),
    );
  }

  for (const relationship of diff.addedRelationships) {
    addChunk(
      insertions,
      graphBlock,
      "",
      addedRelationshipText(relationship, ctx),
    );
  }
}

export function insertionEditsOf(
  insertions: ReadonlyMap<number, Insertion>,
  eol: string,
) {
  const edits = [];

  for (const insertion of insertions.values()) {
    if (insertion.chunks.length === 0) continue;

    const content = insertion.chunks.join(eol);
    const suffix = insertion.hasNewline ? "" : `${eol}${insertion.closeIndent}`;

    edits.push({
      start: insertion.anchor,
      end: insertion.anchor,
      newText: `${eol}${content}${suffix}`,
    });
  }

  return edits;
}

const addedElementStatement: (
  element: Element,
  diff: DocumentDiff,
  ctx: EditContext,
) => Statement = (element, diff, ctx) => {
  const planned = ctx.plan.get(element.id);

  if (!planned) {
    throw new PatchVerificationFailure(
      `no alias was planned for \`${element.id}\``,
    );
  }

  if (element.type === "graph:group") {
    const children = diff.addedElements.filter(
      (child) => child.parent?.elementId === element.id,
    );

    return groupStatement({
      alias: planned.alias,
      ...(element.name === undefined ? {} : { name: element.name }),
      metadata: metadataFor(element.id, ctx),
      body: children.map((child) => addedElementStatement(child, diff, ctx)),
    });
  }

  const natural = naturalId(planned.scope, planned.alias);

  return nodeStatement({
    alias: planned.alias,
    type: element.type,
    ...(element.name === undefined ? {} : { name: element.name }),
    traits: element.traits,
    metadata: metadataFor(element.id, ctx),
    properties: element.properties,
    ...(element.id === natural ? {} : { explicitId: element.id }),
  });
};

function addedRelationshipText(relationship: Relationship, ctx: EditContext) {
  const endpoints = operatorForRelationship(relationship);

  if (!endpoints) {
    throw new UnsupportedPatch(
      `relationship \`${relationship.id}\` cannot be expressed with an edge operator`,
    );
  }

  const from = pathOf(endpoints.fromId, ctx);
  const to = pathOf(endpoints.toId, ctx);

  if (from === undefined || to === undefined) {
    throw new UnsupportedPatch(
      `cannot resolve the endpoints of relationship \`${relationship.id}\``,
    );
  }

  return withEol(
    renderEdge(
      {
        operator: endpoints.operator,
        from,
        to,
        ...(relationship.name === undefined ? {} : { name: relationship.name }),
        traits: relationship.traits,
        metadata: [],
        properties: relationship.properties,
        explicitId: relationship.id,
      },
      1,
    ),
    ctx.eol,
  );
}

export function addChunk(
  insertions: Map<number, Insertion>,
  block: CstNode,
  closeIndent: string,
  text: string,
) {
  const close = closingBraceOf(block);

  if (!close) {
    throw new PatchVerificationFailure("block has no closing brace");
  }

  const anchor = close.leadingTrivia[0]?.span.start ?? close.span.start;
  const existing = insertions.get(anchor);

  if (existing) {
    existing.chunks.push(text);

    return;
  }

  insertions.set(anchor, {
    anchor,
    hasNewline: close.leadingTrivia.some(
      (trivia) => trivia.text.includes("\n") || trivia.text.includes("\r"),
    ),
    closeIndent,
    chunks: [text],
  });
}
