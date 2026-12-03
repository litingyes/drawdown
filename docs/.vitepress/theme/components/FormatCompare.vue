<script setup lang="ts">
import { computed } from "vue";
import { useData } from "vitepress";
import { labelsFor } from "../../lib/labels.ts";
import CodeCompare from "./CodeCompare.vue";

const props = defineProps<{
  before: string;
  after: string;
}>();

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));
</script>

<template>
  <CodeCompare
    :before="props.before"
    :after="props.after"
    :after-label="labels.common.format"
  />
</template>
