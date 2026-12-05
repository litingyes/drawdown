import assert from "node:assert/strict";
import test from "node:test";
import { compileText } from "@drawdown/compiler";
import { applyOperationsToText } from "@drawdown/patch";

void test("an icon property edit projects back to text and recompiles", () => {
  const source = `graph "G" {
  api: service "API" { icon: "drawdown:server" }
}
`;

  const result = applyOperationsToText(source, [
    {
      op: "updateElement",
      id: "api",
      patch: { properties: { icon: "drawdown:database" } },
    },
  ]);

  assert.equal(
    result.status,
    "applied",
    result.diagnostics.map((d) => d.message).join("\n"),
  );

  assert.match(result.text, /icon: "drawdown:database"/);

  const compiled = compileText(result.text, { path: "icons.draw" });

  assert.equal(compiled.state.status, "valid");

  if (compiled.state.status !== "valid") throw new Error("unreachable");

  assert.equal(
    compiled.state.document.models["main"]?.elements["api"]?.properties["icon"],
    "drawdown:database",
  );
});
