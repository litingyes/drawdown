<script setup lang="ts">
import { computed, ref } from "vue";
import { useData } from "vitepress";
import { labelsFor } from "../../lib/labels.ts";

const props = withDefaults(
  defineProps<{
    svg: string;
    label?: string;
    compact?: boolean;
  }>(),
  {
    compact: false,
    label: undefined,
  },
);

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));
const dialog = ref<HTMLDialogElement | null>(null);

function open() {
  dialog.value?.showModal();
}

function close() {
  dialog.value?.close();
}
</script>

<template>
  <div class="dd-canvas" :class="{ 'dd-canvas--compact': compact }">
    <div class="dd-canvas__svg" v-html="props.svg" />
    <button class="dd-canvas__expand" type="button" @click="open">
      {{ labels.common.fullSize }}
    </button>
  </div>
  <dialog ref="dialog" class="dd-lightbox" @click.self="close">
    <header class="dd-lightbox__header">
      <span>{{ label ?? labels.panel.diagram }}</span>
      <button class="dd-copy" type="button" @click="close">
        {{ labels.common.close }}
      </button>
    </header>
    <div class="dd-lightbox__body" v-html="props.svg" />
  </dialog>
</template>
