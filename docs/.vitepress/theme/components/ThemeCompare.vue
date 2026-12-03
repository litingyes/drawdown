<script setup lang="ts">
import { computed } from "vue";
import { useData } from "vitepress";
import { labelsFor } from "../../lib/labels.ts";
import { type ExampleView } from "../../examples/catalog/types.ts";
import SvgCanvas from "./SvgCanvas.vue";

const props = defineProps<{
  id: string;
  example: ExampleView;
}>();

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));

const themes = computed(() =>
  (["default", "blueprint"] as const).map((theme) => ({
    theme,
    variant: props.example.variants?.themes?.[theme],
  })),
);
</script>

<template>
  <div class="dd-theme-compare">
    <figure v-for="entry in themes" :key="entry.theme" class="dd-theme">
      <figcaption>
        <strong>
          {{
            entry.theme === "default"
              ? labels.options.defaultTheme
              : labels.options.blueprintTheme
          }}
        </strong>
        <span class="dd-muted">{{ labels.theme.sameLayout }}</span>
      </figcaption>
      <SvgCanvas
        v-if="entry.variant?.svg"
        :svg="entry.variant.svg"
        :label="
          entry.theme === 'default'
            ? labels.options.defaultTheme
            : labels.options.blueprintTheme
        "
      />
      <div v-else class="dd-empty">{{ labels.playground.noDiagram }}</div>
    </figure>
    <p class="dd-note">{{ labels.theme.caveat }}</p>
  </div>
</template>
