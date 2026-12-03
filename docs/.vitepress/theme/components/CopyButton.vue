<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { useData } from "vitepress";
import { labelsFor } from "../../lib/labels.ts";

const props = withDefaults(
  defineProps<{
    text: string;
    label?: string;
    disabled?: boolean;
  }>(),
  {
    disabled: false,
  },
);

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));
const state = ref<"idle" | "copied" | "failed">("idle");
let timer: ReturnType<typeof setTimeout> | undefined;

async function copy() {
  try {
    await navigator.clipboard.writeText(props.text);

    state.value = "copied";
  } catch {
    state.value = "failed";
  }

  if (timer !== undefined) clearTimeout(timer);

  timer = setTimeout(() => {
    state.value = "idle";
  }, 1600);
}

onBeforeUnmount(() => {
  if (timer !== undefined) clearTimeout(timer);
});
</script>

<template>
  <button
    class="dd-copy"
    type="button"
    :class="`is-${state}`"
    :disabled="props.disabled"
    @click="copy"
  >
    {{
      state === "copied"
        ? labels.common.copied
        : state === "failed"
          ? labels.common.copyFailed
          : (label ?? labels.common.copy)
    }}
  </button>
</template>
