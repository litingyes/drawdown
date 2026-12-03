<script setup lang="ts">
import { computed } from "vue";
import { useData } from "vitepress";
import { labelsFor } from "../../lib/labels.ts";
import { type RenderedDiagnostic } from "../../lib/types.ts";

const props = withDefaults(
  defineProps<{
    diagnostics: readonly RenderedDiagnostic[];
    selectable?: boolean;
    showEmpty?: boolean;
  }>(),
  {
    selectable: false,
    showEmpty: true,
  },
);

const emit = defineEmits<{
  select: [offset: number];
}>();

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));

function keyOf(diagnostic: RenderedDiagnostic, index: number) {
  return `${diagnostic.code}:${diagnostic.line ?? 0}:${diagnostic.column ?? 0}:${index}`;
}

function locationOf(diagnostic: RenderedDiagnostic) {
  if (diagnostic.line === undefined) return diagnostic.path ?? "";

  return diagnostic.column === undefined
    ? String(diagnostic.line)
    : `${diagnostic.line}:${diagnostic.column}`;
}

function select(diagnostic: RenderedDiagnostic) {
  if (!props.selectable || diagnostic.offset === undefined) return;

  emit("select", diagnostic.offset);
}
</script>

<template>
  <div class="dd-diagnostics">
    <p
      v-if="diagnostics.length === 0 && showEmpty"
      class="dd-diagnostics__empty"
    >
      {{ labels.example.noDiagnostics }}
    </p>
    <ul v-else class="dd-diagnostics__list">
      <li
        v-for="(diagnostic, index) in diagnostics"
        :key="keyOf(diagnostic, index)"
        class="dd-diagnostic"
        :class="`is-${diagnostic.severity}`"
      >
        <button
          v-if="selectable && diagnostic.offset !== undefined"
          class="dd-diagnostic__button"
          type="button"
          @click="select(diagnostic)"
        >
          <span class="dd-diagnostic__severity">
            {{ labels.status[diagnostic.severity] }}
          </span>
          <span class="dd-diagnostic__code">{{ diagnostic.code }}</span>
          <span class="dd-diagnostic__message">{{ diagnostic.message }}</span>
          <span class="dd-diagnostic__location">
            {{ locationOf(diagnostic) }}
          </span>
        </button>
        <div v-else class="dd-diagnostic__row">
          <span class="dd-diagnostic__severity">
            {{ labels.status[diagnostic.severity] }}
          </span>
          <span class="dd-diagnostic__code">{{ diagnostic.code }}</span>
          <span class="dd-diagnostic__message">{{ diagnostic.message }}</span>
          <span class="dd-diagnostic__location">
            {{ locationOf(diagnostic) }}
          </span>
        </div>
      </li>
    </ul>
  </div>
</template>
