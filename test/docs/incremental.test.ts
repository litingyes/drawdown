import assert from "node:assert/strict";
import test from "node:test";
import { PipelineSession } from "@drawdown/pipeline";
import {
  INCREMENTAL_SOURCE,
  INCREMENTAL_STEPS,
} from "../../docs/.vitepress/examples/incremental.ts";

void test("the incremental demo follows the documented modes", () => {
  const session = new PipelineSession(INCREMENTAL_SOURCE);

  for (const step of INCREMENTAL_STEPS) {
    const start = session.text.indexOf(step.find);

    assert.ok(start >= 0, `missing edit target for ${step.id}`);

    const result = session.update({
      start,
      end: start + step.find.length,
      newText: step.replace,
    });

    assert.equal(result.state.status, step.expected.state, step.id);

    if (step.expected.compile !== undefined) {
      assert.equal(result.stats.compile.mode, step.expected.compile, step.id);
    }

    if (step.expected.presentation !== undefined) {
      assert.equal(result.stats.mode, step.expected.presentation, step.id);
    }

    if (step.expected.layout !== undefined) {
      assert.equal(result.stats.layout, step.expected.layout, step.id);
    }

    if (step.expected.scene !== undefined) {
      assert.equal(result.stats.scene, step.expected.scene, step.id);
    }

    if (step.expected.state === "invalid") {
      assert.equal(result.scene, undefined, step.id);
    } else {
      assert.ok(result.scene, `${step.id} should render`);
    }
  }
});
