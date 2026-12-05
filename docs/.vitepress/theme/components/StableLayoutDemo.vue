<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from "vue";
import { useData } from "vitepress";
import { type PipelineSession } from "@drawdown/pipeline";
import { labelsFor, pickText } from "../../lib/labels.ts";
import {
  STABILITY_SOURCE,
  STABILITY_STEPS,
  type StabilityStep,
} from "../../examples/stability.ts";
import ModeChip from "./ModeChip.vue";
import SvgCanvas from "./SvgCanvas.vue";

type Engine = typeof import("../../lib/drawdown.ts");

interface Entry {
  readonly id: string;
  readonly label: string;
  readonly layout: string;
  readonly coldMoved: number;
  readonly stableMoved: number;
}

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));
const cold = shallowRef<PipelineSession | null>(null);
const stable = shallowRef<PipelineSession | null>(null);
const coldSvg = ref("");
const stableSvg = ref("");
const entries = ref<Entry[]>([]);
const stepIndex = ref(-1);
const loading = ref(true);
const error = ref("");
const done = computed(() => stepIndex.value >= STABILITY_STEPS.length - 1);
let engine: Engine | undefined;

onMounted(async () => {
  try {
    engine = await import("../../lib/drawdown.ts");

    reset();

    loading.value = false;
  } catch {
    error.value = labels.value.playground.engineError;

    loading.value = false;
  }
});

function reset() {
  if (engine === undefined) return;

  const coldSession = engine.createSession(STABILITY_SOURCE);

  const stableSession = engine.createSession(STABILITY_SOURCE, {
    stability: "stable",
  });

  cold.value = coldSession;

  stable.value = stableSession;

  stepIndex.value = -1;

  coldSvg.value = svgOf(coldSession);

  stableSvg.value = svgOf(stableSession);

  entries.value = [
    {
      coldMoved: 0,
      id: "initial",
      label: labels.value.playground.initial,
      layout: labels.value.modes.none,
      stableMoved: 0,
    },
  ];

  error.value = "";
}

function svgOf(session: PipelineSession) {
  const scene = session.result.scene;

  return scene !== undefined && engine !== undefined
    ? engine.sceneToSvg(scene)
    : "";
}

function apply(session: PipelineSession, step: StabilityStep) {
  const start = session.text.indexOf(step.find);

  if (start < 0) throw new Error(`Cannot find the edit target for ${step.id}.`);

  return session.update({
    start,
    end: start + step.find.length,
    newText: step.replace,
  });
}

function next() {
  const coldSession = cold.value;
  const stableSession = stable.value;

  if (coldSession === null || stableSession === null || done.value) return;

  const step = STABILITY_STEPS[stepIndex.value + 1];

  if (step === undefined) return;

  try {
    const coldUpdate = apply(coldSession, step);
    const stableUpdate = apply(stableSession, step);

    stepIndex.value += 1;

    coldSvg.value = svgOf(coldSession);

    stableSvg.value = svgOf(stableSession);

    entries.value = [
      ...entries.value,
      {
        coldMoved: coldUpdate.stats.movedLayoutObjects,
        id: step.id,
        label: pickText(step.label, lang.value),
        layout: stableUpdate.stats.layout,
        stableMoved: stableUpdate.stats.movedLayoutObjects,
      },
    ];

    error.value = "";
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
  }
}

function runAll() {
  while (!done.value) {
    const before = stepIndex.value;

    next();

    if (stepIndex.value === before) break;
  }
}
</script>

<template>
  <section class="dd-incremental">
    <div class="dd-incremental__toolbar">
      <div class="dd-incremental__buttons">
        <button
          class="dd-button"
          type="button"
          :disabled="done || loading"
          @click="next"
        >
          {{ labels.incremental.next }}
        </button>
        <button
          class="dd-button dd-button--ghost"
          type="button"
          :disabled="done || loading"
          @click="runAll"
        >
          {{ labels.incremental.runAll }}
        </button>
        <button
          class="dd-button dd-button--ghost"
          type="button"
          :disabled="loading"
          @click="reset"
        >
          {{ labels.incremental.reset }}
        </button>
      </div>
      <span class="dd-muted">
        {{ stepIndex + 1 }} / {{ STABILITY_STEPS.length }}
      </span>
    </div>

    <p v-if="loading" class="dd-muted">{{ labels.playground.loading }}</p>
    <p v-if="error" class="dd-error">{{ error }}</p>

    <div class="dd-stable__grid">
      <div class="dd-stable__pane">
        <p class="dd-stable__head">{{ labels.stability.cold }}</p>
        <SvgCanvas
          v-if="coldSvg"
          :svg="coldSvg"
          :label="labels.stability.cold"
        />
        <div v-else class="dd-empty">{{ labels.playground.noDiagram }}</div>
      </div>
      <div class="dd-stable__pane">
        <p class="dd-stable__head">{{ labels.stability.stable }}</p>
        <SvgCanvas
          v-if="stableSvg"
          :svg="stableSvg"
          :label="labels.stability.stable"
        />
        <div v-else class="dd-empty">{{ labels.playground.noDiagram }}</div>
      </div>
    </div>

    <div class="dd-table-wrap">
      <table class="dd-table dd-log">
        <thead>
          <tr>
            <th>{{ labels.incremental.step }}</th>
            <th>{{ labels.playground.layout }}</th>
            <th>{{ labels.stability.cold }} · {{ labels.stability.moved }}</th>
            <th>
              {{ labels.stability.stable }} · {{ labels.stability.moved }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="entry in entries" :key="entry.id">
            <td>{{ entry.label }}</td>
            <td><ModeChip :mode="entry.layout" group="layout" /></td>
            <td class="dd-log__number">{{ entry.coldMoved }}</td>
            <td class="dd-log__number">{{ entry.stableMoved }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.dd-stable__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 14px;
  margin-bottom: 14px;
}

.dd-stable__pane {
  min-width: 0;
}

.dd-stable__head {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--vp-c-text-2);
}

@media (max-width: 960px) {
  .dd-stable__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
