import assert from "node:assert/strict";
import test from "node:test";
import { compileText } from "@drawdown/compiler";
import { type Operation } from "@drawdown/operations";
import { applyOperationsToText } from "@drawdown/patch";
import { OPERATION_CASES } from "../../docs/.vitepress/examples/operations.ts";

for (const operationCase of OPERATION_CASES) {
  void test(`operation example ${operationCase.id} projects the documented text`, () => {
    const result = applyOperationsToText(
      operationCase.before,
      operationCase.operations as readonly Operation[],
    );

    assert.equal(result.status, "applied");

    assert.equal(result.text, operationCase.after);

    assert.equal(result.diagnostics.length, 0);

    const compiled = compileText(operationCase.after);

    assert.equal(compiled.state.status, "valid");
  });
}
