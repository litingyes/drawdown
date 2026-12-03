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

const directions = computed(() =>
  (["right", "left", "up", "down"] as const).map((direction) => ({
    direction,
    variant: props.example.variants?.directions?.[direction],
  })),
);
</script>

<template>
  <div class="dd-directions">
    <figure
      v-for="entry in directions"
      :key="entry.direction"
      class="dd-direction"
    >
      <figcaption>
        <strong>{{ labels.options[entry.direction] }}</strong>
        <span v-if="entry.variant?.width" class="dd-muted">
          {{ entry.variant.width }} × {{ entry.variant.height }}
        </span>
      </figcaption>
      <SvgCanvas
        v-if="entry.variant?.svg"
        :svg="entry.variant.svg"
        :label="labels.options[entry.direction]"
        compact
      />
      <div v-else class="dd-empty">{{ labels.playground.noDiagram }}</div>
    </figure>
  </div>
</template>
