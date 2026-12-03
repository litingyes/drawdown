<script setup lang="ts">
defineProps<{
  mode: string;
  group?: string;
}>();
</script>

<template>
  <span
    class="dd-chip"
    :class="[`dd-chip--${group ?? 'default'}`, `dd-mode--${mode}`]"
  >
    {{ mode }}
  </span>
</template>
