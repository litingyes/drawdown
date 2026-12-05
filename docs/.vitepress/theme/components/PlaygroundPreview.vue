<script setup lang="ts">
import { computed } from "vue";
import { useData } from "vitepress";
import { labelsFor } from "../../lib/labels.ts";
import { type SessionSummary } from "../../lib/playground.ts";
import CodeBlock from "./CodeBlock.vue";
import JsonBlock from "./JsonBlock.vue";
import ModeChip from "./ModeChip.vue";

const props = defineProps<{
  tab: string;
  svg: string;
  ir: unknown;
  view: unknown;
  layout: unknown;
  scene: unknown;
  session: SessionSummary | null;
}>();

const emit = defineEmits<{
  "update:tab": [tab: string];
}>();

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));

const tabs = computed(() => [
  { key: "diagram", label: labels.value.panel.diagram },
  { key: "svg", label: labels.value.panel.svg },
  { key: "ir", label: labels.value.panel.ir },
  { key: "view", label: labels.value.panel.view },
  { key: "layout", label: labels.value.panel.layout },
  { key: "scene", label: labels.value.panel.scene },
  { key: "session", label: labels.value.panel.session },
]);
</script>

<template>
  <div class="dd-preview">
    <div class="dd-tabs" role="tablist">
      <button
        v-for="entry in tabs"
        :key="entry.key"
        class="dd-tab"
        type="button"
        role="tab"
        :aria-selected="props.tab === entry.key"
        @click="emit('update:tab', entry.key)"
      >
        {{ entry.label }}
      </button>
    </div>

    <div class="dd-preview__body">
      <template v-if="props.tab === 'diagram'">
        <div
          v-if="props.svg"
          class="dd-canvas dd-canvas--playground"
          v-html="props.svg"
        />
        <div v-else class="dd-empty">
          <strong>{{ labels.playground.noDiagram }}</strong>
        </div>
      </template>

      <template v-else-if="props.tab === 'svg'">
        <CodeBlock
          v-if="props.svg"
          :code="props.svg"
          :label="labels.panel.svg"
        />
        <div v-else class="dd-empty">{{ labels.common.noResult }}</div>
      </template>

      <JsonBlock
        v-else-if="props.tab === 'ir'"
        :value="props.ir"
        :label="labels.panel.ir"
      />

      <JsonBlock
        v-else-if="props.tab === 'view'"
        :value="props.view"
        :label="labels.panel.view"
      />

      <JsonBlock
        v-else-if="props.tab === 'layout'"
        :value="props.layout"
        :label="labels.panel.layout"
      />

      <JsonBlock
        v-else-if="props.tab === 'scene'"
        :value="props.scene"
        :label="labels.panel.scene"
      />

      <template v-else>
        <div v-if="props.session" class="dd-session">
          <div class="dd-session__row">
            <span>{{ labels.playground.compile }}</span>
            <ModeChip :mode="props.session.compile" group="compile" />
          </div>
          <div class="dd-session__row">
            <span>{{ labels.playground.presentation }}</span>
            <ModeChip :mode="props.session.presentation" group="presentation" />
          </div>
          <div class="dd-session__row">
            <span>{{ labels.playground.layout }}</span>
            <ModeChip :mode="props.session.layout" group="layout" />
          </div>
          <div class="dd-session__row">
            <span>{{ labels.playground.movedLayout }}</span>
            <span class="dd-log__number">
              {{ props.session.keptLayout }} / {{ props.session.movedLayout }}
            </span>
          </div>
          <div class="dd-session__row">
            <span>{{ labels.playground.scene }}</span>
            <ModeChip :mode="props.session.scene" group="scene" />
          </div>
          <div class="dd-session__row">
            <span>{{ labels.incremental.viewReuse }}</span>
            <span class="dd-log__number">
              {{ props.session.reusedView }} / {{ props.session.rebuiltView }} /
              {{ props.session.removedView }}
            </span>
          </div>
          <div class="dd-session__row">
            <span>{{ labels.incremental.sceneReuse }}</span>
            <span class="dd-log__number">
              {{ props.session.reusedScene }} /
              {{ props.session.rebuiltScene }} /
              {{ props.session.removedScene }}
            </span>
          </div>
          <div class="dd-session__row">
            <span>{{ labels.incremental.patch }}</span>
            <span class="dd-log__number">
              +{{ props.session.added.length }} ~{{
                props.session.updated.length
              }}
              -{{ props.session.removed.length }}
            </span>
          </div>
          <div v-if="props.session.added.length" class="dd-session__ids">
            <strong>{{ labels.incremental.added }}</strong>
            <code v-for="id in props.session.added" :key="id">{{ id }}</code>
          </div>
          <div v-if="props.session.updated.length" class="dd-session__ids">
            <strong>{{ labels.incremental.updated }}</strong>
            <code v-for="id in props.session.updated" :key="id">{{ id }}</code>
          </div>
          <div v-if="props.session.removed.length" class="dd-session__ids">
            <strong>{{ labels.incremental.removed }}</strong>
            <code v-for="id in props.session.removed" :key="id">{{ id }}</code>
          </div>
        </div>
        <p v-else class="dd-muted">{{ labels.common.noResult }}</p>
      </template>
    </div>
  </div>
</template>
