<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, ref, watch } from 'vue';
import { t } from '../i18n.js';
import type { ChatContextItem } from '../protocol/index.js';
import { contextIcon } from './context-icon.js';
import { matchesParts } from './model-filter.js';
import './words.js';

// What the menu of the context shows: a line to type parts of a name in and the contexts the member may take, one per
// line with the mark of its kind; the current one is marked. Typing narrows them, the arrows move, Enter picks.
// spec: brief/client-app.md#контекст-беседы-в-клиентском-приложении (main repository)
const props = defineProps<{ items: ChatContextItem[]; current: string | null }>();
const emit = defineEmits<{ pick: [id: string] }>();

const query = ref('');
const at = ref(0);
const found = computed(() => props.items.filter(i => matchesParts(query.value, i.title)));
watch(query, () => {
  at.value = 0;
});

function key(e: KeyboardEvent): void {
  const n = found.value.length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    at.value = n === 0 ? 0 : (at.value + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const row = found.value[at.value];
    if (row !== undefined) {
      emit('pick', row.id);
    }
  }
}
</script>

<template>
  <div class="flex max-h-[min(var(--reka-popover-content-available-height,70vh),24rem)] w-64 max-w-[90vw] flex-col text-xs" data-context-list>
    <label class="flex shrink-0 items-center gap-1.5 border-b border-default px-2 py-1 text-muted">
      <UIcon name="i-lucide-search" class="shrink-0" />
      <input
        v-model="query" type="text" autofocus autocomplete="off" spellcheck="false"
        class="w-full min-w-0 bg-transparent text-default outline-none placeholder:text-dimmed"
        :placeholder="t('context.search')" :aria-label="t('context.search')" data-context-search @keydown="key"
      >
    </label>
    <div class="min-h-0 flex-1 overflow-y-auto p-1" role="listbox">
      <button
        v-for="(c, i) in found" :key="c.id" type="button" role="option" :aria-checked="current === c.id" :title="c.title"
        class="flex w-full min-w-0 items-center gap-1.5 rounded px-1.5 py-0.5 text-left hover:bg-elevated"
        :class="[at === i ? 'bg-elevated/60' : '', current === c.id ? 'text-primary' : 'text-default']"
        :data-context-item="c.id" @click="emit('pick', c.id)"
      >
        <UIcon :name="contextIcon(c.kind)" class="shrink-0" /><span class="min-w-0 flex-1 truncate">{{ c.title }}</span>
      </button>
      <p v-if="found.length === 0" class="px-1.5 py-0.5 text-dimmed" data-context-none>{{ t('model.none') }}</p>
    </div>
  </div>
</template>
