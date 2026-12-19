<script setup lang="ts">
// One parameter of a form of settings: its name and hint on the left, its control on the right on a wide screen,
// one under the other on a narrow one. The control is the slot: a switch, a choice, a value changed in place.
// spec: brief/client-app.md#библиотека-компонентов-клиента (main repository)
defineProps<{ label: string; hint?: string; name?: string }>();
</script>

<template>
  <div class="grid min-w-0 gap-1 border-b border-default py-2 last:border-b-0 sm:grid-cols-[minmax(10rem,14rem)_1fr] sm:items-start sm:gap-4" v-bind="{ ['data-field']: name ?? '' }">
    <div class="min-w-0 pt-1">
      <div class="text-sm text-highlighted">{{ label }}</div>
      <div v-if="hint" class="text-xs text-dimmed">{{ hint }}</div>
    </div>
    <div class="min-w-0">
      <slot />
    </div>
  </div>
</template>
