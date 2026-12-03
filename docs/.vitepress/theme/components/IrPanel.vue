<script setup lang="ts">
import { computed, ref } from "vue";
import { useData } from "vitepress";
import { labelsFor } from "../../lib/labels.ts";
import { type ExampleView } from "../../examples/catalog/types.ts";
import JsonBlock from "./JsonBlock.vue";

const props = withDefaults(
  defineProps<{
    id: string;
    example: ExampleView;
    defaultTab?: "document" | "draft" | "locations";
  }>(),
  {
    defaultTab: "document",
  },
);

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));

const tabs = computed(() => {
  const entries: {
    key: "document" | "draft" | "locations";
    label: string;
    value?: unknown;
  }[] = [];

  if (props.example.document !== undefined) {
    entries.push({
      key: "document",
      label: labels.value.compiler.document,
      value: props.example.document,
    });
  }

  if (props.example.draft !== undefined) {
    entries.push({
      key: "draft",
      label: labels.value.compiler.draft,
      value: props.example.draft,
    });
  }

  if (props.example.locations !== undefined) {
    entries.push({
      key: "locations",
      label: labels.value.compiler.locations,
    });
  }

  return entries;
});

const active = ref(props.defaultTab);

const current = computed(() => {
  const selected = tabs.value.find((tab) => tab.key === active.value);

  return selected ?? tabs.value[0];
});
</script>

<template>
  <div class="dd-ir">
    <div class="dd-tabs" role="tablist">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        class="dd-tab"
        type="button"
        role="tab"
        :aria-selected="current?.key === tab.key"
        @click="active = tab.key"
      >
        {{ tab.label }}
      </button>
    </div>

    <template v-if="current">
      <div v-if="current.key === 'locations'" class="dd-table-wrap">
        <table class="dd-table">
          <thead>
            <tr>
              <th>id</th>
              <th>kind</th>
              <th>declaration</th>
              <th>line</th>
              <th>alias</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="location in example.locations" :key="location.id">
              <td><code>{{ location.id }}</code></td>
              <td>{{ location.kind }}</td>
              <td>{{ location.declaration }}</td>
              <td>{{ location.line }}:{{ location.column }}</td>
              <td><code>{{ location.alias || "—" }}</code></td>
            </tr>
          </tbody>
        </table>
      </div>
      <JsonBlock v-else :value="current.value" :label="current.label" />
    </template>
    <p v-else class="dd-muted">{{ labels.common.noResult }}</p>
  </div>
</template>
