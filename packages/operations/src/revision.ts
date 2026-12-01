import { createHash } from "node:crypto";
import { canonicalJson, type SemanticDocument } from "@drawdown/core";

/** Content hash of the semantic document; the revision used by operations. */
export function computeRevision(document: SemanticDocument) {
  return createHash("sha256").update(canonicalJson(document)).digest("hex");
}
