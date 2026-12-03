<script setup lang="ts">
import { computed } from "vue";
import { useData } from "vitepress";
import { isChinese, labelsFor, pickText } from "../../lib/labels.ts";
import {
  type ExampleData,
  type ExampleLevel,
  type ExampleView,
  PAGE_BY_ID,
} from "../../examples/catalog/types.ts";

const props = defineProps<{
  data: ExampleData;
}>();

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));
const chinese = computed(() => isChinese(lang.value));

const cards = computed(() =>
  props.data.gallery
    .map((id) => props.data.examples[id])
    .filter((example): example is ExampleView => example !== undefined),
);

function pageHref(example: ExampleView) {
  const prefix = chinese.value ? "/zh" : "";
  const page = PAGE_BY_ID.get(example.page);

  if (page === undefined || page.slug === "index") return `${prefix}/examples/`;

  return `${prefix}/examples/${page.slug}`;
}

function playgroundHref(example: ExampleView) {
  const prefix = chinese.value ? "/zh" : "";

  return `${prefix}/playground?example=${encodeURIComponent(example.id)}`;
}

function pageTitle(example: ExampleView) {
  const page = PAGE_BY_ID.get(example.page);

  return page === undefined ? "" : pickText(page.title, lang.value);
}

function levelOf(level: ExampleLevel) {
  switch (level) {
    case "basic":
      return labels.value.example.levelBasic;
    case "intermediate":
      return labels.value.example.levelIntermediate;
    default:
      return labels.value.example.levelAdvanced;
  }
}
</script>

<template>
  <div class="dd-gallery">
    <article
      v-for="example in cards"
      :key="example.id"
      class="dd-gallery__card"
    >
      <div class="dd-gallery__preview" v-html="example.svg" />
      <div class="dd-gallery__body">
        <div class="dd-gallery__meta">
          <span class="dd-badge">{{ levelOf(example.level) }}</span>
          <span class="dd-muted">{{ pageTitle(example) }}</span>
        </div>
        <a class="dd-gallery__title" :href="pageHref(example)">
          {{ pickText(example.title, lang) }}
        </a>
        <p>{{ pickText(example.summary, lang) }}</p>
        <a class="dd-link" :href="playgroundHref(example)">
          {{ labels.example.open }}
        </a>
      </div>
    </article>
  </div>
</template>
