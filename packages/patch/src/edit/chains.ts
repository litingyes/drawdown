import { type Id, type SourceSpan } from "@drawdown/core";
import {
  formatStatement,
  type ChainExpression,
  type EdgeOperator,
  type QualifiedName,
} from "@drawdown/language";
import { statementKey, type StatementSite } from "../cst.ts";
import { type DocumentDiff } from "../diff.ts";
import { type TextEdit } from "../edits.ts";
import { PatchVerificationFailure, UnsupportedPatch } from "../errors.ts";
import { operatorForRelationship } from "../render/relationship.ts";
import { renderEdge, stripLeadingIndent } from "../render/statements.ts";
import { type EditContext } from "./context.ts";
import { pathOf, requireSite, withEol } from "./helpers.ts";

const ZERO: SourceSpan = { start: 0, end: 0 };

interface LinkSite {
  readonly id: Id;
  readonly operator: EdgeOperator;
  readonly fromId: Id;
  readonly toId: Id;
}

export interface ChainSplit {
  readonly key: string;
  readonly site: StatementSite;
  readonly links: readonly Id[];
  readonly removed: ReadonlySet<Id>;
  readonly updated: ReadonlySet<Id>;
}

/**
 * A chain statement has no per-link syntax, so touching one link means
 * rewriting the whole statement. Untouched runs stay chain expressions and a
 * touched link becomes a standalone edge with an explicit id; a chain whose
 * links are all removed is a deletion instead.
 *
 * Anonymous relationship ids are derived from the *textual* endpoint order, so
 * a run keeps the operator and the order it was written with; only a touched
 * link is re-rendered from its semantic ends, and it carries its id explicitly.
 */
export function planChainSplits(
  diff: DocumentDiff,
  ctx: EditContext,
  forced: ReadonlySet<string>,
) {
  const removed = new Set(diff.removedRelationships.map(({ id }) => id));

  const updated = new Set(
    diff.updatedRelationships.map((change) => change.after.id),
  );

  const groups = new Map<
    string,
    { span: SourceSpan; links: { id: Id; index: number; count: number }[] }
  >();

  for (const location of ctx.compiled.locations.values()) {
    if (location.kind !== "relationship" || !location.chain) continue;

    const span = location.statementSpan;

    if (!span) continue;

    const key = statementKey(span);
    const group = groups.get(key);

    if (group) {
      group.links.push({
        id: location.id,
        index: location.chain.linkIndex,
        count: location.chain.linkCount,
      });
    } else {
      groups.set(key, {
        span,
        links: [
          {
            id: location.id,
            index: location.chain.linkIndex,
            count: location.chain.linkCount,
          },
        ],
      });
    }
  }

  const splits = new Map<string, ChainSplit>();

  for (const [key, group] of groups) {
    const ids = group.links
      .toSorted((first, second) => first.index - second.index)
      .map(({ id }) => id);

    const linkCount = group.links[0]?.count;

    if (linkCount !== undefined && ids.length !== linkCount) {
      throw new PatchVerificationFailure(
        `chain \`${ids[0] ?? key}\` is missing a link`,
      );
    }

    const removedIds = ids.filter((id) => removed.has(id));
    const updatedIds = ids.filter((id) => updated.has(id));

    if (
      !forced.has(key) &&
      removedIds.length === 0 &&
      updatedIds.length === 0
    ) {
      continue;
    }

    if (removedIds.length === ids.length) continue;

    splits.set(key, {
      key,
      site: requireSite(ctx, group.span, ids[0] ?? key),
      links: ids,
      removed: new Set(removedIds),
      updated: new Set(updatedIds),
    });
  }

  return splits;
}

export function chainSplitEdit(
  split: ChainSplit,
  ctx: EditContext,
  stabilize: ReadonlySet<Id>,
) {
  const links = linkSites(split, ctx);
  const depth = chainDepth(split, ctx);
  const segments: string[] = [];
  let run: LinkSite[] = [];

  const flush = () => {
    if (run.length === 0) return;

    segments.push(renderRun(run, ctx, depth));

    run = [];
  };

  for (const link of links) {
    if (split.removed.has(link.id)) {
      flush();

      continue;
    }

    if (split.updated.has(link.id) || stabilize.has(link.id)) {
      flush();

      segments.push(renderLink(link.id, ctx, depth));

      continue;
    }

    run.push(link);
  }

  flush();

  if (segments.length === 0) {
    throw new PatchVerificationFailure(
      `chain \`${split.links[0] ?? split.key}\` has no surviving link`,
    );
  }

  return {
    start: split.site.node.span.start,
    end: split.site.node.span.end,
    newText: withEol(stripLeadingIndent(segments.join("\n"), depth), ctx.eol),
  } satisfies TextEdit;
}

function linkSites(split: ChainSplit, ctx: EditContext) {
  const statement = split.site.statement;

  if (statement?.kind !== "chain") {
    throw new PatchVerificationFailure(
      `chain \`${split.key}\` is not a chain statement`,
    );
  }

  const targetBySpan = new Map(
    ctx.compiled.references.map((reference) => [
      `${reference.span.start}:${reference.span.end}`,
      reference.targetId,
    ]),
  );

  const targetOf = (span: SourceSpan, label: string) => {
    const target = targetBySpan.get(`${span.start}:${span.end}`);

    if (target === undefined) {
      throw new PatchVerificationFailure(
        `cannot resolve the ${label} of chain \`${split.key}\``,
      );
    }

    return target;
  };

  const sites: LinkSite[] = [];
  let previous = targetOf(statement.from.span, "head");

  for (const [index, id] of split.links.entries()) {
    const link = statement.links[index];

    if (!link) {
      throw new PatchVerificationFailure(
        `chain \`${split.key}\` is missing link ${index}`,
      );
    }

    const toId = targetOf(link.to.span, `target of link ${index}`);

    sites.push({ id, operator: link.operator, fromId: previous, toId });

    previous = toId;
  }

  return sites;
}

function renderRun(
  links: readonly LinkSite[],
  ctx: EditContext,
  depth: number,
) {
  const [head] = links;

  if (!head) {
    throw new PatchVerificationFailure("a chain run has no head");
  }

  const statement = {
    kind: "chain",
    from: qualifiedName(requirePath(head.fromId, ctx)),
    links: links.map((link) => ({
      operator: link.operator,
      to: qualifiedName(requirePath(link.toId, ctx)),
      span: ZERO,
    })),
    span: ZERO,
    leadingComments: [],
  } satisfies ChainExpression;

  return formatStatement(statement, depth).join("\n");
}

function renderLink(id: Id, ctx: EditContext, depth: number) {
  const relationship = relationshipOf(id, ctx);
  const endpoints = operatorForRelationship(relationship);

  if (!endpoints) {
    throw new UnsupportedPatch(
      `chain link \`${id}\` cannot be expressed with the built-in edge operators`,
    );
  }

  return renderEdge(
    {
      operator: endpoints.operator,
      from: requirePath(endpoints.fromId, ctx),
      to: requirePath(endpoints.toId, ctx),
      ...(relationship.name === undefined ? {} : { name: relationship.name }),
      traits: relationship.traits,
      metadata: [],
      properties: relationship.properties,
      explicitId: relationship.id,
    },
    depth,
  );
}

function requirePath(id: Id, ctx: EditContext) {
  const path = pathOf(id, ctx);

  if (path === undefined) {
    throw new UnsupportedPatch(`cannot resolve the path of \`${id}\``);
  }

  return path;
}

function relationshipOf(id: Id, ctx: EditContext) {
  const relationship = ctx.after.models[ctx.modelId]?.relationships[id];

  if (!relationship) {
    throw new PatchVerificationFailure(`relationship \`${id}\` is missing`);
  }

  return relationship;
}

function chainDepth(split: ChainSplit, ctx: EditContext) {
  const location = ctx.compiled.locations.get(split.links[0] ?? split.key);

  if (!location?.chain) {
    throw new PatchVerificationFailure(`\`${split.key}\` is not a chain`);
  }

  return location.scope.length + 1;
}

function qualifiedName(path: string) {
  return { parts: path.split("."), span: ZERO } satisfies QualifiedName;
}
