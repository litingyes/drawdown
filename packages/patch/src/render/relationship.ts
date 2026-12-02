import { type Relationship } from "@drawdown/core";
import { type EdgeOperator } from "@drawdown/language";

interface EdgeEndpoints {
  readonly operator: EdgeOperator;
  readonly fromId: string;
  readonly toId: string;
}

export function operatorForRelationship(relationship: Relationship) {
  const [first, second] = relationship.ends;

  if (!first || !second) return undefined;

  if (
    relationship.type === "graph:directed-edge" ||
    relationship.type === "graph:bidirectional-edge"
  ) {
    if (first.role !== "source" || second.role !== "target") return undefined;

    return {
      operator: relationship.type === "graph:directed-edge" ? "->" : "<->",
      fromId: first.ref.elementId,
      toId: second.ref.elementId,
    } satisfies EdgeEndpoints;
  }

  if (relationship.type === "graph:undirected-edge") {
    if (first.role !== "end" || second.role !== "end") return undefined;

    return {
      operator: "--",
      fromId: first.ref.elementId,
      toId: second.ref.elementId,
    } satisfies EdgeEndpoints;
  }

  return undefined;
}
