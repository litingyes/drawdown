<script setup lang="ts">
import { computed } from "vue";
import { useData } from "vitepress";
import { labelsFor } from "../../lib/labels.ts";
import CopyButton from "./CopyButton.vue";

const props = defineProps<{
  code: string;
  label?: string;
}>();

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));
</script>

<template>
  <div class="dd-code">
    <div class="dd-code__header">
      <span class="dd-code__label">{{ label ?? labels.common.source }}</span>
      <CopyButton :text="props.code" />
    </div>
    <pre class="dd-code__pre"><code>{{ props.code }}</code></pre>
  </div>
</template>
