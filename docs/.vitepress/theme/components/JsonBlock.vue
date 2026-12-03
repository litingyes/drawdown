<script setup lang="ts">
import { computed } from "vue";
import { useData } from "vitepress";
import { labelsFor } from "../../lib/labels.ts";
import CopyButton from "./CopyButton.vue";

const props = withDefaults(
  defineProps<{
    value: unknown;
    label?: string;
    collapsed?: boolean;
  }>(),
  {
    collapsed: false,
  },
);

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));

const json = computed(() =>
  props.value === undefined ? "" : JSON.stringify(props.value, null, 2),
);
</script>

<template>
  <div class="dd-json">
    <details v-if="collapsed" class="dd-json__details">
      <summary>{{ label ?? labels.panel.ir }}</summary>
      <div class="dd-json__body">
        <CopyButton v-if="json" :text="json" />
        <pre v-if="json" class="dd-code__pre"><code>{{ json }}</code></pre>
        <p v-else class="dd-muted">{{ labels.common.noResult }}</p>
      </div>
    </details>
    <div v-else class="dd-json__open">
      <div class="dd-code__header">
        <span class="dd-code__label">{{ label ?? labels.panel.ir }}</span>
        <CopyButton v-if="json" :text="json" />
      </div>
      <pre v-if="json" class="dd-code__pre"><code>{{ json }}</code></pre>
      <p v-else class="dd-muted">{{ labels.common.noResult }}</p>
    </div>
  </div>
</template>
