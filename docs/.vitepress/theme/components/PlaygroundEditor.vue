<script setup lang="ts">
import { computed, ref } from "vue";
import { useData } from "vitepress";
import { labelsFor } from "../../lib/labels.ts";

const text = defineModel<string>({ required: true });

const emit = defineEmits<{
  format: [];
}>();

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));
const textarea = ref<HTMLTextAreaElement | null>(null);
const gutter = ref<HTMLElement | null>(null);
const lineCount = computed(() => text.value.split("\n").length);

const lineNumbers = computed(() =>
  Array.from({ length: lineCount.value }, (_, index) => index + 1),
);

function onScroll() {
  if (textarea.value !== null && gutter.value !== null) {
    gutter.value.scrollTop = textarea.value.scrollTop;
  }
}

function onKeydown(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();

    emit("format");

    return;
  }

  if (event.key === "Tab") {
    event.preventDefault();

    indent(event.shiftKey);
  }
}

function indent(outdent: boolean) {
  const element = textarea.value;

  if (element === null) return;

  const value = text.value;
  const start = element.selectionStart;
  const end = element.selectionEnd;

  if (outdent) {
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;

    const lineEnd =
      value.indexOf("\n", end) === -1 ? value.length : value.indexOf("\n", end);

    const block = value.slice(lineStart, lineEnd);
    const next = block.replace(/^ {1,2}/gm, "");

    text.value = value.slice(0, lineStart) + next + value.slice(lineEnd);

    requestAnimationFrame(() => {
      element.setSelectionRange(lineStart, lineStart + next.length);
    });

    return;
  }

  const insertion = "  ";

  text.value = value.slice(0, start) + insertion + value.slice(end);

  requestAnimationFrame(() => {
    element.setSelectionRange(
      start + insertion.length,
      start + insertion.length,
    );
  });
}

function selectOffset(offset: number) {
  const element = textarea.value;

  if (element === null) return;

  const clamped = Math.max(0, Math.min(offset, text.value.length));
  const line = text.value.slice(0, clamped).split("\n").length;

  element.focus();

  element.setSelectionRange(clamped, clamped);

  element.scrollTop = Math.max(0, (line - 1) * 21 - element.clientHeight / 2);
}

defineExpose({ selectOffset });
</script>

<template>
  <div class="dd-editor">
    <div ref="gutter" class="dd-editor__gutter" aria-hidden="true">
      <span v-for="number in lineNumbers" :key="number">{{ number }}</span>
    </div>
    <textarea
      ref="textarea"
      v-model="text"
      class="dd-editor__input"
      :aria-label="labels.playground.editorLabel"
      autocapitalize="off"
      autocomplete="off"
      autocorrect="off"
      spellcheck="false"
      wrap="off"
      @keydown="onKeydown"
      @scroll="onScroll"
    />
  </div>
</template>
