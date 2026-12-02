import { type Id, type SourceSpan } from "@drawdown/core";
import { statementSite, type StatementSite } from "../cst.ts";
import { type EditContext } from "./context.ts";
import { PatchVerificationFailure } from "../errors.ts";
import { naturalId } from "../render/syntax.ts";

export function metadataOf(site: StatementSite) {
  const statement = site.statement;

  if (
    statement?.kind === "node" ||
    statement?.kind === "edge" ||
    statement?.kind === "group"
  ) {
    return statement.metadata;
  }

  return [];
}

export function requireSite(
  ctx: EditContext,
  span: SourceSpan | undefined,
  id: Id,
) {
  const site = statementSite(ctx.syntax, span);

  if (!site) {
    throw new PatchVerificationFailure(
      `cannot find the statement for \`${id}\``,
    );
  }

  return site;
}

export function pathOf(id: Id, ctx: EditContext) {
  const planned = ctx.plan.get(id);

  if (planned) return naturalId(planned.scope, planned.alias);

  const location = ctx.compiled.locations.get(id);

  if (!location || location.kind !== "element") return undefined;

  return naturalId(location.scope, location.alias);
}

export function withEol(text: string, eol: string) {
  return text.replaceAll("\n", eol);
}
