<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from "vue";
import { useData } from "vitepress";
import { type PipelineSession, type PipelineUpdate } from "@drawdown/pipeline";
import { labelsFor, pickText } from "../../lib/labels.ts";
import {
  INCREMENTAL_SOURCE,
  INCREMENTAL_STEPS,
  type IncrementalStep,
} from "../../examples/incremental.ts";
import CodeBlock from "./CodeBlock.vue";
import ModeChip from "./ModeChip.vue";

type Engine = typeof import("../../lib/drawdown.ts");

type State = "valid" | "invalid" | "incomplete";

interface LogEntry {
  readonly id: string;
  readonly label: string;
  readonly state: State;
  readonly compile: string;
  readonly presentation: string;
  readonly layout: string;
  readonly scene: string;
  readonly viewReused: number;
  readonly viewRebuilt: number;
  readonly added: number;
  readonly updated: number;
  readonly removed: number;
}

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));
const session = shallowRef<PipelineSession | null>(null);
const text = ref(INCREMENTAL_SOURCE);
const svg = ref("");
const entries = ref<LogEntry[]>([]);
const stepIndex = ref(-1);
const loading = ref(true);
const error = ref("");
const done = computed(() => stepIndex.value >= INCREMENTAL_STEPS.length - 1);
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

function initialEntry(current: PipelineSession) {
  const scene = current.result.scene;

  svg.value = scene !== undefined && engine ? engine.sceneToSvg(scene) : "";

  return {
    added: 0,
    compile: labels.value.playground.initial,
    id: "initial",
    label: labels.value.playground.initial,
    layout: labels.value.modes.none,
    presentation: labels.value.playground.initial,
    removed: 0,
    scene: labels.value.modes.none,
    state: current.result.state.status,
    updated: 0,
    viewRebuilt: 0,
    viewReused: 0,
  };
}

function reset() {
  if (!engine) return;

  const created = engine.createSession(INCREMENTAL_SOURCE);

  session.value = created;

  stepIndex.value = -1;

  text.value = created.text;

  entries.value = [initialEntry(created)];

  error.value = "";
}

function next() {
  const current = session.value;

  if (current === null || done.value) return;

  const step = INCREMENTAL_STEPS[stepIndex.value + 1];

  if (step === undefined) return;

  const start = current.text.indexOf(step.find);

  if (start < 0) {
    error.value = `Cannot find the edit target for step ${step.id}.`;

    return;
  }

  const update = current.update({
    start,
    end: start + step.find.length,
    newText: step.replace,
  });

  stepIndex.value += 1;

  text.value = current.text;

  svg.value =
    update.scene !== undefined && engine ? engine.sceneToSvg(update.scene) : "";

  entries.value = [...entries.value, entryOf(step, update)];

  error.value = "";
}

function runAll() {
  while (!done.value) {
    const before = stepIndex.value;

    next();

    if (stepIndex.value === before) break;
  }
}

function entryOf(step: IncrementalStep, update: PipelineUpdate) {
  return {
    added: update.scenePatch?.added.length ?? 0,
    compile: update.stats.compile.mode,
    id: step.id,
    label: pickText(step.label, lang.value),
    layout: update.stats.layout,
    presentation: update.stats.mode,
    removed: update.scenePatch?.removed.length ?? 0,
    scene: update.stats.scene,
    state: update.state.status,
    updated: update.scenePatch?.updated.length ?? 0,
    viewRebuilt: update.stats.rebuiltViewItems,
    viewReused: update.stats.reusedViewItems,
  };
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
        {{ stepIndex + 1 }} / {{ INCREMENTAL_STEPS.length }}
      </span>
    </div>

    <p v-if="loading" class="dd-muted">{{ labels.playground.loading }}</p>
    <p v-if="error" class="dd-error">{{ error }}</p>

    <div class="dd-incremental__grid">
      <CodeBlock :code="text" :label="labels.common.source" />
      <div class="dd-incremental__preview">
        <div v-if="svg" class="dd-canvas" v-html="svg" />
        <div v-else class="dd-empty">
          <strong>{{ labels.playground.noDiagram }}</strong>
          <span>{{ labels.status.invalid }}</span>
        </div>
      </div>
    </div>

    <div class="dd-table-wrap">
      <table class="dd-table dd-log">
        <thead>
          <tr>
            <th>{{ labels.incremental.step }}</th>
            <th>{{ labels.incremental.state }}</th>
            <th>{{ labels.playground.compile }}</th>
            <th>{{ labels.playground.presentation }}</th>
            <th>{{ labels.playground.layout }}</th>
            <th>{{ labels.playground.scene }}</th>
            <th>{{ labels.incremental.viewReuse }}</th>
            <th>{{ labels.incremental.patch }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="entry in entries" :key="entry.id">
            <td>{{ entry.label }}</td>
            <td>
              <span class="dd-badge" :class="`is-${entry.state}`">
                {{ labels.status[entry.state] }}
              </span>
            </td>
            <td><ModeChip :mode="entry.compile" group="compile" /></td>
            <td>
              <ModeChip :mode="entry.presentation" group="presentation" />
            </td>
            <td><ModeChip :mode="entry.layout" group="layout" /></td>
            <td><ModeChip :mode="entry.scene" group="scene" /></td>
            <td class="dd-log__number">
              {{ entry.viewReused }} / {{ entry.viewRebuilt }}
            </td>
            <td class="dd-log__number">
              +{{ entry.added }} ~{{ entry.updated }} -{{ entry.removed }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
