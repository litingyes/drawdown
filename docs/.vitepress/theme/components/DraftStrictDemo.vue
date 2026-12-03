<script setup lang="ts">
import { computed } from "vue";
import { useData } from "vitepress";
import { labelsFor } from "../../lib/labels.ts";
import { type ExampleView } from "../../examples/catalog/types.ts";
import CodeBlock from "./CodeBlock.vue";
import DiagnosticsList from "./DiagnosticsList.vue";
import SvgCanvas from "./SvgCanvas.vue";

const props = defineProps<{
  id: string;
  example: ExampleView;
}>();

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));

const modes = computed(() =>
  (
    [
      { key: "draft", label: labels.value.options.draftMode },
      { key: "strict", label: labels.value.options.strictMode },
    ] as const
  ).map((entry) => ({
    ...entry,
    variant: props.example.variants?.strict?.[entry.key],
  })),
);
</script>

<template>
  <div class="dd-strict">
    <div class="dd-strict__source">
      <CodeBlock :code="example.source" />
    </div>
    <div class="dd-strict__modes">
      <section v-for="entry in modes" :key="entry.key" class="dd-strict__mode">
        <header class="dd-strict__header">
          <strong>{{ entry.label }}</strong>
          <span
            v-if="entry.variant"
            class="dd-badge"
            :class="`is-${entry.variant.status}`"
          >
            {{ labels.status[entry.variant.status] }}
          </span>
        </header>
        <SvgCanvas
          v-if="entry.variant?.svg"
          :svg="entry.variant.svg"
          :label="entry.label"
        />
        <div v-else class="dd-empty">{{ labels.playground.noDiagram }}</div>
        <DiagnosticsList
          v-if="entry.variant"
          :diagnostics="entry.variant.diagnostics"
          :show-empty="false"
        />
      </section>
    </div>
    <p class="dd-note">{{ labels.compiler.strictCaveat }}</p>
  </div>
</template>
