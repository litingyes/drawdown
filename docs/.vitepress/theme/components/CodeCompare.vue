<script setup lang="ts">
import { computed } from "vue";
import { useData } from "vitepress";
import { diffLines } from "../../lib/diff.ts";
import { labelsFor } from "../../lib/labels.ts";
import CopyButton from "./CopyButton.vue";

const props = defineProps<{
  before: string;
  after: string;
  beforeLabel?: string;
  afterLabel?: string;
}>();

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));
const diff = computed(() => diffLines(props.before, props.after));
</script>

<template>
  <div class="dd-compare">
    <div class="dd-compare__pane">
      <div class="dd-compare__header">
        <span>{{ beforeLabel ?? labels.common.before }}</span>
        <CopyButton :text="before" />
      </div>
      <pre
        class="dd-code__pre"
      ><code><span v-for="(line, index) in diff.before" :key="`b-${index}`" class="dd-diff-line" :class="`is-${line.kind}`">{{ line.text || " " }}{{ "\n" }}</span></code></pre>
    </div>
    <div class="dd-compare__pane">
      <div class="dd-compare__header">
        <span>{{ afterLabel ?? labels.common.after }}</span>
        <CopyButton :text="after" />
      </div>
      <pre
        class="dd-code__pre"
      ><code><span v-for="(line, index) in diff.after" :key="`a-${index}`" class="dd-diff-line" :class="`is-${line.kind}`">{{ line.text || " " }}{{ "\n" }}</span></code></pre>
    </div>
  </div>
</template>
