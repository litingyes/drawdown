<script setup lang="ts">
import { computed } from "vue";
import { useData } from "vitepress";
import { isChinese, labelsFor, pickText } from "../../lib/labels.ts";
import { type Direction, type ThemeKey } from "../../lib/types.ts";
import {
  type ExampleView,
  type VariantView,
} from "../../examples/catalog/types.ts";
import CodeBlock from "./CodeBlock.vue";
import DiagnosticsList from "./DiagnosticsList.vue";
import SvgCanvas from "./SvgCanvas.vue";

const props = withDefaults(
  defineProps<{
    id: string;
    example: ExampleView;
    variant?: string;
  }>(),
  {
    variant: undefined,
  },
);

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));
const title = computed(() => pickText(props.example.title, lang.value));
const summary = computed(() => pickText(props.example.summary, lang.value));

const level = computed(() => {
  switch (props.example.level) {
    case "basic":
      return labels.value.example.levelBasic;
    case "intermediate":
      return labels.value.example.levelIntermediate;
    default:
      return labels.value.example.levelAdvanced;
  }
});

const selected = computed<VariantView>(() => {
  if (props.variant === undefined) return props.example;

  const themed = props.example.variants?.themes?.[props.variant as ThemeKey];

  if (themed !== undefined) return themed;

  const directed =
    props.example.variants?.directions?.[props.variant as Direction];

  if (directed !== undefined) return directed;

  return props.example;
});

const intentional = computed(() => props.example.status !== "valid");

const playgroundHref = computed(() => {
  const base = isChinese(lang.value) ? "/zh/playground" : "/playground";

  const view =
    props.example.view === undefined
      ? ""
      : `&view=${encodeURIComponent(props.example.view)}`;

  return `${base}?example=${encodeURIComponent(props.id)}${view}`;
});
</script>

<template>
  <article class="dd-example" :class="`is-${selected.status}`">
    <header class="dd-example__header">
      <div class="dd-example__intro">
        <h3>{{ title }}</h3>
        <p>{{ summary }}</p>
      </div>
      <div class="dd-example__badges">
        <span class="dd-badge">{{ level }}</span>
        <span class="dd-badge" :class="`is-${selected.status}`">
          {{ labels.status[selected.status] }}
        </span>
      </div>
    </header>

    <div class="dd-example__body">
      <div class="dd-example__preview">
        <SvgCanvas v-if="selected.svg" :svg="selected.svg" :label="title" />
        <div v-else class="dd-empty">
          <strong>{{ labels.playground.noDiagram }}</strong>
          <span v-if="intentional">{{ labels.example.intentional }}</span>
        </div>
        <DiagnosticsList
          v-if="selected.diagnostics.length > 0"
          :diagnostics="selected.diagnostics"
          :show-empty="false"
        />
      </div>

      <div class="dd-example__source">
        <CodeBlock :code="example.source" />
      </div>
    </div>

    <footer class="dd-example__footer">
      <span class="dd-muted">{{ example.id }}</span>
      <a class="dd-link" :href="playgroundHref">
        {{ labels.example.open }}
      </a>
    </footer>
  </article>
</template>
