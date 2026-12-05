import assert from "node:assert/strict";
import test from "node:test";
import { PipelineSession } from "@drawdown/pipeline";
import {
  STABILITY_SOURCE,
  STABILITY_STEPS,
} from "../../docs/.vitepress/examples/stability.ts";

function run(session: PipelineSession, stepId: string) {
  const step = STABILITY_STEPS.find((candidate) => candidate.id === stepId);

  assert.ok(step, `missing step ${stepId}`);

  const start = session.text.indexOf(step.find);

  assert.ok(start >= 0, `missing edit target for ${step.id}`);

  return session.update({
    start,
    end: start + step.find.length,
    newText: step.replace,
  });
}

void test("the stability demo follows the documented movement counts", () => {
  const cold = new PipelineSession(STABILITY_SOURCE);

  const stable = new PipelineSession(STABILITY_SOURCE, {
    stability: "stable",
  });

  for (const step of STABILITY_STEPS) {
    const coldUpdate = run(cold, step.id);
    const stableUpdate = run(stable, step.id);

    assert.equal(coldUpdate.state.status, "valid", step.id);

    assert.equal(stableUpdate.state.status, "valid", step.id);

    assert.equal(coldUpdate.stats.layout, step.expected.layout, step.id);

    assert.equal(stableUpdate.stats.layout, step.expected.layout, step.id);

    assert.equal(
      coldUpdate.stats.movedLayoutObjects,
      step.expected.coldMoved,
      `${step.id}: cold movement`,
    );

    assert.equal(
      stableUpdate.stats.movedLayoutObjects,
      step.expected.stableMoved,
      `${step.id}: stable movement`,
    );

    assert.ok(coldUpdate.scene, step.id);

    assert.ok(stableUpdate.scene, step.id);
  }

  assert.equal(cold.text, stable.text);

  assert.deepEqual(
    cold.result.layout?.nodes.map((node) => node.id).toSorted(),
    stable.result.layout?.nodes.map((node) => node.id).toSorted(),
  );
});

void test("the demo contrasts a cold layout with a stable one", () => {
  const cold = new PipelineSession(STABILITY_SOURCE);

  const stable = new PipelineSession(STABILITY_SOURCE, {
    stability: "stable",
  });

  for (const step of STABILITY_STEPS.slice(0, 3)) {
    const coldUpdate = run(cold, step.id);
    const stableUpdate = run(stable, step.id);

    assert.ok(
      coldUpdate.stats.movedLayoutObjects >
        stableUpdate.stats.movedLayoutObjects,
      `${step.id} should show a cold/stable difference`,
    );

    assert.equal(stableUpdate.stats.movedLayoutObjects, 0, step.id);
  }

  const property = STABILITY_STEPS[3];

  assert.ok(property);

  const coldProperty = run(cold, property.id);
  const stableProperty = run(stable, property.id);

  assert.equal(coldProperty.stats.layout, "reused");

  assert.equal(stableProperty.stats.layout, "reused");

  assert.equal(stableProperty.stats.movedLayoutObjects, 0);
});
