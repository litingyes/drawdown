import { canonicalJson } from "@drawdown/core";
import { type ChainExpression, type EdgeDeclaration } from "@drawdown/language";
import { extractExplicitId } from "../draft.ts";
import { propertyRecord } from "../properties.ts";

export function siteKeyOf(statement: EdgeDeclaration | ChainExpression) {
  if (statement.kind === "chain") {
    const links = statement.links
      .map((link) => `${link.operator}${link.to.parts.join(".")}`)
      .join(",");

    return `chain|${statement.from.parts.join(".")}|${links}`;
  }

  const explicit = extractExplicitId(propertyRecord(statement.properties));

  const id =
    explicit.id ??
    (explicit.invalid === undefined
      ? ""
      : `!${canonicalJson(explicit.invalid)}`);

  return `edge|${statement.alias ?? ""}|${id}|${statement.operator}|${statement.from.parts.join(".")}|${statement.to.parts.join(".")}`;
}
