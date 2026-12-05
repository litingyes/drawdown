<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useData } from "vitepress";
import { type PipelineResult, type PipelineUpdate } from "@drawdown/pipeline";
import {
  EXAMPLES,
  EXAMPLES_BY_ID,
  PLAYGROUND_DEFAULT_ID,
} from "../../examples/catalog/index.ts";
import { EXAMPLE_PAGES } from "../../examples/catalog/types.ts";
import { labelsFor, pickText } from "../../lib/labels.ts";
import { type Direction, type RenderedDiagnostic } from "../../lib/types.ts";
import { type SessionSummary } from "../../lib/playground.ts";
import CopyButton from "./CopyButton.vue";
import DiagnosticsList from "./DiagnosticsList.vue";
import PlaygroundEditor from "./PlaygroundEditor.vue";
import PlaygroundPreview from "./PlaygroundPreview.vue";

type Engine = typeof import("../../lib/drawdown.ts");

type Status = "valid" | "invalid" | "incomplete";

interface Dimensions {
  readonly width: number;
  readonly height: number;
}

const defaultSource = EXAMPLES_BY_ID.get(PLAYGROUND_DEFAULT_ID)?.source ?? "";
const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));
const text = ref(defaultSource);
const presetId = ref(PLAYGROUND_DEFAULT_ID);
const viewName = ref("auto");
const viewNames = ref<readonly string[]>([]);
const direction = ref<"auto" | Direction>("auto");
const theme = ref("auto");
const themeNames = ref<readonly string[]>([]);
const strict = ref(false);
const stable = ref(false);
const tab = ref("diagram");
const loading = ref(true);
const error = ref("");
const status = ref<Status>("valid");
const svg = ref("");
const ir = ref<unknown>(undefined);
const view = ref<unknown>(undefined);
const layout = ref<unknown>(undefined);
const scene = ref<unknown>(undefined);
const diagnostics = ref<readonly RenderedDiagnostic[]>([]);
const summary = ref<SessionSummary | null>(null);
const dimensions = ref<Dimensions | null>(null);
const counts = ref({ edges: 0, groups: 0, nodes: 0 });
const rebuilt = ref(false);
const editor = ref<{ selectOffset: (offset: number) => void } | null>(null);

const presetGroups = computed(() =>
  EXAMPLE_PAGES.map((page) => ({
    examples: EXAMPLES.filter((example) => example.page === page.id),
    page,
  })).filter((group) => group.examples.length > 0),
);

let engine: Engine | undefined;
let session: ReturnType<Engine["createSession"]> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

onMounted(async () => {
  try {
    engine = await import("../../lib/drawdown.ts");

    const params = new URLSearchParams(window.location.search);
    const requested = params.get("example");
    const requestedView = params.get("view");
    const requestedTheme = params.get("theme");
    const spec = requested === null ? undefined : EXAMPLES_BY_ID.get(requested);

    if (spec !== undefined) {
      presetId.value = spec.id;

      text.value = spec.source;

      viewName.value = requestedView ?? "auto";

      theme.value = requestedTheme ?? spec.theme ?? "auto";
    } else {
      if (requestedView !== null) viewName.value = requestedView;

      if (requestedTheme !== null) theme.value = requestedTheme;
    }

    createSession(false);
  } catch {
    error.value = labels.value.playground.engineError;
  } finally {
    loading.value = false;
  }
});

onBeforeUnmount(() => {
  if (timer !== undefined) clearTimeout(timer);
});

function cancelPending() {
  if (timer === undefined) return;

  clearTimeout(timer);

  timer = undefined;
}

function createSession(markRebuilt: boolean) {
  if (engine === undefined) return;

  cancelPending();

  session = engine.createSession(text.value, {
    ...(direction.value === "auto" ? {} : { direction: direction.value }),
    ...(viewName.value === "auto" ? {} : { view: viewName.value }),
    ...(theme.value === "auto" ? {} : { theme: theme.value }),
    ...(stable.value ? { stability: "stable" } : {}),
    strict: strict.value,
  });

  applyResult(session.result, markRebuilt);
}

function applyResult(result: PipelineResult | PipelineUpdate, isNew: boolean) {
  status.value = result.state.status;

  viewNames.value = result.views.map((entry) => entry.name);

  themeNames.value = result.themes.map((entry) => entry.name);

  if (
    result.state.status === "valid" &&
    viewName.value !== "auto" &&
    !viewNames.value.includes(viewName.value)
  ) {
    viewName.value = "auto";

    createSession(true);

    updateUrl(presetId.value);

    return;
  }

  if (
    result.state.status === "valid" &&
    theme.value !== "auto" &&
    result.themeError !== undefined
  ) {
    theme.value = "auto";

    createSession(true);

    updateUrl(presetId.value);

    return;
  }

  diagnostics.value =
    engine === undefined
      ? []
      : engine.renderedDiagnostics(result.state.diagnostics, result.source);

  ir.value =
    result.state.status === "valid"
      ? result.state.document
      : result.state.draft;

  view.value = result.view;

  layout.value = result.layout;

  scene.value = result.scene;

  svg.value =
    result.scene !== undefined && engine !== undefined
      ? engine.sceneToSvg(result.scene)
      : "";

  dimensions.value =
    result.scene === undefined
      ? null
      : { height: result.scene.height, width: result.scene.width };

  counts.value = {
    edges: result.layout?.edges.length ?? 0,
    groups: result.layout?.groups.length ?? 0,
    nodes: result.layout?.nodes.length ?? 0,
  };

  summary.value = "stats" in result ? summaryOf(result) : initialSummary();

  rebuilt.value = isNew;
}

function summaryOf(update: PipelineUpdate) {
  const patch = update.scenePatch;

  return {
    added: patch?.added ?? [],
    compile: update.stats.compile.mode,
    keptLayout: update.stats.keptLayoutObjects,
    layout: update.stats.layout,
    movedLayout: update.stats.movedLayoutObjects,
    presentation: update.stats.mode,
    removed: patch?.removed ?? [],
    rebuiltView: update.stats.rebuiltViewItems,
    removedScene: update.stats.removedSceneObjects,
    removedView: update.stats.removedViewItems,
    rebuiltScene: update.stats.rebuiltSceneObjects,
    reusedScene: update.stats.reusedSceneObjects,
    reusedView: update.stats.reusedViewItems,
    scene: update.stats.scene,
    updated: patch?.updated ?? [],
  };
}

function initialSummary() {
  return {
    added: [],
    compile: labels.value.playground.initial,
    keptLayout: 0,
    layout: labels.value.modes.none,
    movedLayout: 0,
    presentation: labels.value.playground.initial,
    removed: [],
    rebuiltView: 0,
    removedScene: 0,
    removedView: 0,
    rebuiltScene: 0,
    reusedScene: 0,
    reusedView: 0,
    scene: labels.value.modes.none,
    updated: [],
  };
}

function onInput(value: string) {
  text.value = value;

  error.value = "";

  if (timer !== undefined) clearTimeout(timer);

  timer = setTimeout(() => {
    if (session === null) return;

    applyResult(session.setText(value), false);
  }, 150);
}

function onFormat() {
  if (engine === undefined) return;

  cancelPending();

  const formatted = engine.formatSource(text.value);

  if (!formatted.ok) {
    error.value = labels.value.playground.formatError;

    return;
  }

  text.value = formatted.text;

  error.value = "";

  if (session !== null) applyResult(session.setText(formatted.text), false);
}

function onReset() {
  const spec = EXAMPLES_BY_ID.get(presetId.value);

  if (spec === undefined) return;

  text.value = spec.source;

  viewName.value = spec.view ?? "auto";

  theme.value = spec.theme ?? "auto";

  error.value = "";

  createSession(true);

  updateUrl(presetId.value);
}

function onPresetChange(event: Event) {
  const id = (event.target as HTMLSelectElement).value;
  const spec = EXAMPLES_BY_ID.get(id);

  if (spec === undefined) return;

  presetId.value = id;

  text.value = spec.source;

  viewName.value = spec.view ?? "auto";

  theme.value = spec.theme ?? "auto";

  error.value = "";

  createSession(true);

  updateUrl(id);
}

function onViewChange(event: Event) {
  viewName.value = (event.target as HTMLSelectElement).value;

  createSession(true);

  updateUrl(presetId.value);
}

function onDirectionChange(event: Event) {
  direction.value = (event.target as HTMLSelectElement).value as
    | "auto"
    | Direction;

  createSession(true);
}

function onThemeChange(event: Event) {
  theme.value = (event.target as HTMLSelectElement).value;

  createSession(true);

  updateUrl(presetId.value);
}

function onStrictChange(event: Event) {
  strict.value = (event.target as HTMLInputElement).checked;

  createSession(true);
}

function onStableChange(event: Event) {
  stable.value = (event.target as HTMLInputElement).checked;

  createSession(true);
}

function updateUrl(id: string) {
  if (typeof window === "undefined") return;

  const url = new URL(window.location.href);

  url.searchParams.set("example", id);

  if (viewName.value === "auto") url.searchParams.delete("view");
  else url.searchParams.set("view", viewName.value);

  if (theme.value === "auto") url.searchParams.delete("theme");
  else url.searchParams.set("theme", theme.value);

  window.history.replaceState({}, "", url);
}

function selectDiagnostic(offset: number) {
  editor.value?.selectOffset(offset);
}

function downloadSvg() {
  if (svg.value.length === 0) return;

  const blob = new Blob([svg.value], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = "drawdown.svg";

  anchor.click();

  URL.revokeObjectURL(url);
}
</script>

<template>
  <div class="dd-playground">
    <header class="dd-playground__toolbar">
      <div class="dd-playground__controls">
        <label class="dd-field">
          <span>{{ labels.options.preset }}</span>
          <select :value="presetId" @change="onPresetChange">
            <optgroup
              v-for="group in presetGroups"
              :key="group.page.id"
              :label="pickText(group.page.title, lang)"
            >
              <option
                v-for="example in group.examples"
                :key="example.id"
                :value="example.id"
              >
                {{ pickText(example.title, lang) }}
              </option>
            </optgroup>
          </select>
        </label>

        <label class="dd-field">
          <span>{{ labels.options.view }}</span>
          <select :value="viewName" @change="onViewChange">
            <option value="auto">{{ labels.options.auto }}</option>
            <option v-for="name in viewNames" :key="name" :value="name">
              {{ name }}
            </option>
          </select>
        </label>

        <label class="dd-field">
          <span>{{ labels.options.direction }}</span>
          <select :value="direction" @change="onDirectionChange">
            <option value="auto">{{ labels.options.auto }}</option>
            <option value="right">{{ labels.options.right }}</option>
            <option value="left">{{ labels.options.left }}</option>
            <option value="up">{{ labels.options.up }}</option>
            <option value="down">{{ labels.options.down }}</option>
          </select>
        </label>

        <label class="dd-field">
          <span>{{ labels.options.theme }}</span>
          <select :value="theme" @change="onThemeChange">
            <option value="auto">{{ labels.options.auto }}</option>
            <option value="default">{{ labels.options.defaultTheme }}</option>
            <option value="blueprint">
              {{ labels.options.blueprintTheme }}
            </option>
            <option v-for="name in themeNames" :key="name" :value="name">
              {{ name }}
            </option>
          </select>
        </label>

        <label class="dd-toggle">
          <input type="checkbox" :checked="strict" @change="onStrictChange" />
          <span>{{ labels.options.strict }}</span>
        </label>

        <label class="dd-toggle">
          <input type="checkbox" :checked="stable" @change="onStableChange" />
          <span>{{ labels.options.stable }}</span>
        </label>
      </div>

      <div class="dd-playground__actions">
        <button class="dd-button" type="button" @click="onFormat">
          {{ labels.common.format }}
        </button>
        <button
          class="dd-button dd-button--ghost"
          type="button"
          @click="onReset"
        >
          {{ labels.common.reset }}
        </button>
        <CopyButton
          :text="svg"
          :label="labels.playground.copySvg"
          :disabled="svg.length === 0"
        />
        <button
          class="dd-button dd-button--ghost"
          type="button"
          :disabled="svg.length === 0"
          @click="downloadSvg"
        >
          {{ labels.playground.downloadSvg }}
        </button>
      </div>
    </header>

    <p v-if="loading" class="dd-playground__loading">
      {{ labels.playground.loading }}
    </p>
    <p v-if="error" class="dd-error">{{ error }}</p>

    <div class="dd-playground__grid">
      <section class="dd-playground__pane">
        <div class="dd-playground__pane-head">
          <span>{{ labels.common.source }}</span>
          <span class="dd-muted">{{ text.length }}</span>
        </div>
        <PlaygroundEditor
          ref="editor"
          v-model="text"
          @format="onFormat"
          @update:model-value="onInput"
        />
        <div class="dd-playground__diagnostics">
          <div class="dd-playground__pane-head">
            <span>{{ labels.example.diagnostics }}</span>
            <span class="dd-muted">{{ diagnostics.length }}</span>
          </div>
          <DiagnosticsList
            :diagnostics="diagnostics"
            selectable
            @select="selectDiagnostic"
          />
        </div>
      </section>

      <section class="dd-playground__pane dd-playground__pane--preview">
        <PlaygroundPreview
          v-model:tab="tab"
          :svg="svg"
          :ir="ir"
          :view="view"
          :layout="layout"
          :scene="scene"
          :session="summary"
        />
        <footer class="dd-playground__status">
          <span class="dd-badge" :class="`is-${status}`">
            {{ labels.status[status] }}
          </span>
          <span>{{ counts.nodes }} {{ labels.playground.nodes }}</span>
          <span>{{ counts.edges }} {{ labels.playground.edges }}</span>
          <span>{{ counts.groups }} {{ labels.playground.groups }}</span>
          <span v-if="dimensions">
            {{ dimensions.width }} × {{ dimensions.height }}
          </span>
          <span v-if="rebuilt" class="dd-muted">
            {{ labels.playground.rebuilt }}
          </span>
        </footer>
        <p class="dd-playground__hint">{{ labels.playground.hint }}</p>
      </section>
    </div>
  </div>
</template>
