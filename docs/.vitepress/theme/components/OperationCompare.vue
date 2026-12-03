<script setup lang="ts">
import { computed } from "vue";
import { useData } from "vitepress";
import { labelsFor, pickText } from "../../lib/labels.ts";
import { type VariantView } from "../../examples/catalog/types.ts";
import { type OperationCase } from "../../examples/operations.ts";
import CodeCompare from "./CodeCompare.vue";
import JsonBlock from "./JsonBlock.vue";
import SvgCanvas from "./SvgCanvas.vue";

const props = defineProps<{
  operationCase: OperationCase;
  result?: VariantView;
}>();

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));
const title = computed(() => pickText(props.operationCase.title, lang.value));

const summary = computed(() =>
  pickText(props.operationCase.summary, lang.value),
);
</script>

<template>
  <article class="dd-operation">
    <header class="dd-operation__header">
      <h3>{{ title }}</h3>
      <p>{{ summary }}</p>
    </header>
    <CodeCompare :before="operationCase.before" :after="operationCase.after" />
    <div class="dd-operation__details">
      <JsonBlock
        :value="operationCase.operations"
        :label="labels.operations.operations"
        collapsed
      />
      <div v-if="result?.svg" class="dd-operation__result">
        <SvgCanvas :svg="result.svg" :label="title" compact />
      </div>
    </div>
  </article>
</template>
