import { type Id, type Relationship, type SourceSpan } from "@drawdown/core";
import { tokensOf } from "@drawdown/language";
import { leadingStartOf, separatorEndAfter } from "../blocks.ts";
import { type StatementSite } from "../cst.ts";
import { metadataOf, pathOf, requireSite, withEol } from "./helpers.ts";
import { metadataFor } from "./metadata.ts";
import { type EditContext } from "./context.ts";
import { PatchVerificationFailure, UnsupportedPatch } from "../errors.ts";
import { operatorForRelationship } from "../render/relationship.ts";
import {
  renderEdge,
  renderNode,
  stripLeadingIndent,
} from "../render/statements.ts";
import { naturalId } from "../render/syntax.ts";

export function elementEdit(
  id: Id,
  location: {
    readonly scope: readonly string[];
    readonly alias: string;
    readonly explicitId?: string;
  },
  site: StatementSite,
  ctx: EditContext,
) {
  const element = ctx.after.models[ctx.modelId]?.elements[id];

  if (!element) {
    throw new PatchVerificationFailure(`element \`${id}\` is missing`);
  }

  const depth = location.scope.length + 1;
  const natural = naturalId(location.scope, location.alias);

  const explicitId =
    location.explicitId ?? (element.id !== natural ? element.id : undefined);

  const text = withEol(
    stripLeadingIndent(
      renderNode(
        {
          alias: location.alias,
          type: element.type,
          ...(element.name === undefined ? {} : { name: element.name }),
          traits: element.traits,
          metadata: metadataFor(id, ctx, site),
          properties: element.properties,
          ...(explicitId === undefined ? {} : { explicitId }),
        },
        depth,
      ),
      depth,
    ),
    ctx.eol,
  );

  return {
    start: site.node.span.start,
    end: site.node.span.end,
    newText: text,
  };
}

export function relationshipEdit(
  relationship: Relationship,
  location: {
    readonly scope: readonly string[];
    readonly alias: string;
    readonly explicitId?: string;
    readonly chain?: unknown;
    readonly statementSpan?: SourceSpan;
  },
  ctx: EditContext,
) {
  const site = requireSite(ctx, location.statementSpan, relationship.id);

  if (location.chain) {
    throw new UnsupportedPatch(
      `updating chain member \`${relationship.id}\` is not supported yet`,
    );
  }

  if (site.statement?.kind !== "edge") {
    throw new PatchVerificationFailure(
      `relationship \`${relationship.id}\` is not declared by an edge statement`,
    );
  }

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

  const alias = location.alias.length > 0 ? location.alias : undefined;
  const natural = naturalId(location.scope, location.alias);

  const explicitId =
    alias === undefined
      ? relationship.id
      : (location.explicitId ??
        (relationship.id !== natural ? relationship.id : undefined));

  const depth = location.scope.length + 1;

  const text = withEol(
    stripLeadingIndent(
      renderEdge(
        {
          ...(alias === undefined ? {} : { alias }),
          operator: endpoints.operator,
          from,
          to,
          ...(relationship.name === undefined
            ? {}
            : { name: relationship.name }),
          traits: relationship.traits,
          metadata: metadataOf(site),
          properties: relationship.properties,
          ...(explicitId === undefined ? {} : { explicitId }),
        },
        depth,
      ),
      depth,
    ),
    ctx.eol,
  );

  return {
    start: site.node.span.start,
    end: site.node.span.end,
    newText: text,
  };
}

export function groupLabelEdit(
  id: Id,
  name: string | undefined,
  location: { readonly alias: string },
  site: StatementSite,
) {
  if (name === undefined) {
    throw new PatchVerificationFailure(`group \`${id}\` has no name`);
  }

  const tokens = tokensOf(site.node);

  const groupIndex = tokens.findIndex(
    (token) => token.kind === "identifier" && token.text === "group",
  );

  if (groupIndex < 0) {
    throw new PatchVerificationFailure(
      `group \`${id}\` has no \`group\` keyword`,
    );
  }

  const groupToken = tokens[groupIndex]!;
  const next = tokens[groupIndex + 1];
  const label = next?.kind === "string" ? next : undefined;

  if (name === location.alias) {
    if (!label) return undefined;

    return {
      start: label.leadingTrivia[0]?.span.start ?? label.span.start,
      end: label.span.end,
      newText: "",
    };
  }

  const quoted = JSON.stringify(name);

  if (label) {
    return { start: label.span.start, end: label.span.end, newText: quoted };
  }

  return {
    start: groupToken.span.end,
    end: groupToken.span.end,
    newText: ` ${quoted}`,
  };
}

export function deletionOf(site: StatementSite) {
  return {
    start: leadingStartOf(site.node),
    end: separatorEndAfter(site.block, site.node) ?? site.node.span.end,
    newText: "",
  };
}
