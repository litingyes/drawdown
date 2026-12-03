<script setup lang="ts">
import { computed } from "vue";
import { useData } from "vitepress";
import { labelsFor } from "../../lib/labels.ts";
import { type ManifestView } from "../../examples/catalog/types.ts";

const props = defineProps<{
  manifest: ManifestView;
}>();

const { lang } = useData();
const labels = computed(() => labelsFor(lang.value));
</script>

<template>
  <div class="dd-manifest">
    <div class="dd-table-wrap">
      <table class="dd-table">
        <thead>
          <tr>
            <th>{{ labels.table.type }}</th>
            <th>{{ labels.table.capabilities }}</th>
            <th>{{ labels.table.properties }}</th>
            <th>{{ labels.table.shape }}</th>
            <th>{{ labels.table.extends }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="type in props.manifest.types" :key="type.id">
            <td><code>{{ type.id }}</code></td>
            <td>
              <span
                v-for="capability in type.capabilities"
                :key="capability"
                class="dd-badge dd-badge--capability"
              >
                {{ capability }}
              </span>
            </td>
            <td>
              <template v-if="type.schema?.properties">
                <code
                  v-for="(_property, name) in type.schema.properties"
                  :key="name"
                  class="dd-property"
                  >{{ name
                  }}{{ type.schema.required?.includes(name) ? "*" : "" }}</code
                >
              </template>
              <span v-else>—</span>
            </td>
            <td>{{ type.shape ?? "—" }}</td>
            <td><code>{{ type.extends ?? "—" }}</code></td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="dd-table-wrap">
      <table class="dd-table">
        <thead>
          <tr>
            <th>{{ labels.table.id }}</th>
            <th>{{ labels.table.properties }}</th>
            <th>{{ labels.table.description }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="trait in props.manifest.traits" :key="trait.id">
            <td><code>{{ trait.id }}</code></td>
            <td>
              <template v-if="trait.schema?.properties">
                <code
                  v-for="(_property, name) in trait.schema.properties"
                  :key="name"
                  class="dd-property"
                  >{{ name
                  }}{{ trait.schema.required?.includes(name) ? "*" : "" }}</code
                >
              </template>
              <span v-else>—</span>
            </td>
            <td>{{ trait.description ?? "—" }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
