<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';

// The line that narrows a list: an icon, the field, a clear button while something is typed; Escape clears it.
// spec: brief/client-app.md#библиотека-компонентов-клиента (main repository)
defineProps<{ placeholder: string; name?: string }>();
const query = defineModel<string>({ required: true });
</script>

<template>
  <label class="flex min-w-0 items-center gap-1.5 rounded border border-default bg-default px-2 py-1 text-sm text-muted focus-within:border-primary" v-bind="{ ['data-' + (name ?? 'search')]: '' }">
    <UIcon name="i-lucide-search" class="size-4 shrink-0" />
    <input
      v-model="query" type="search" autocomplete="off" spellcheck="false" :placeholder="placeholder" :aria-label="placeholder"
      class="w-full min-w-0 bg-transparent text-default outline-none placeholder:text-dimmed [&::-webkit-search-cancel-button]:hidden"
      @keydown.escape="query = ''"
    >
    <button v-if="query !== ''" type="button" class="shrink-0 text-dimmed hover:text-default" :aria-label="placeholder" @click="query = ''">
      <UIcon name="i-lucide-x" class="size-4" />
    </button>
  </label>
</template>
