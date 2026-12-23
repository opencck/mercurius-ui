<script lang="ts">
export type { PickItem, PickSection } from './pick.js';
</script>

<script setup lang="ts">
import type { PickSection } from './pick.js';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, nextTick, ref, watch } from 'vue';
import { matchesParts } from '../chat/model-filter.js';
import { ASKS_ICON } from '../app/sidebar.js';
import { t } from '../i18n.js';
import '../chat/words.js';

// What a menu with a search shows: a line to type parts of a name in and the items, one per line, in sections; the
// current one is marked. Typing narrows them, the arrows move, Enter picks. A section without items is not shown.
// `name` names the parts for tests and styles: `data-<name>-item`.
// spec: brief/client-app.md#вид-консоль (main repository) — меню проектов и меню чатов
const props = withDefaults(defineProps<{ sections: PickSection[]; current?: string | null; placeholder: string; name: string; dotHint?: string }>(), { current: null, dotHint: '' });
const emit = defineEmits<{ pick: [id: string] }>();

const query = ref('');
const at = ref(0);
const root = ref<HTMLElement | null>(null);
const shown = computed(() => props.sections
  .map(s => ({ title: s.title ?? '', items: s.items.filter(i => matchesParts(query.value, `${i.label} ${i.detail ?? ''}`)) }))
  .filter(s => s.items.length > 0));
const rows = computed(() => shown.value.flatMap(s => s.items));
const marked = computed(() => rows.value[at.value]?.id ?? null);
watch(query, () => {
  at.value = 0;
});
const part = (what: string, value = ''): Record<string, string> => ({ [`data-${props.name}-${what}`]: value });

function key(e: KeyboardEvent): void {
  const n = rows.value.length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    at.value = n === 0 ? 0 : (at.value + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
    void nextTick(() => root.value?.querySelector<HTMLElement>('[data-pick-at]')?.scrollIntoView({ block: 'nearest' }));
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (marked.value !== null) {
      emit('pick', marked.value);
    }
  }
}
</script>

<template>
  <div ref="root" class="flex max-h-[min(var(--reka-popover-content-available-height,70vh),24rem)] w-72 max-w-[90vw] flex-col text-xs" v-bind="part('list')">
    <label class="flex shrink-0 items-center gap-1.5 border-b border-default px-2 py-1 text-muted">
      <UIcon name="i-lucide-search" class="shrink-0" />
      <input
        v-model="query" type="text" autofocus autocomplete="off" spellcheck="false"
        class="w-full min-w-0 bg-transparent text-default outline-none placeholder:text-dimmed"
        :placeholder="placeholder" :aria-label="placeholder" v-bind="part('search')" @keydown="key"
      >
    </label>
    <div class="min-h-0 flex-1 overflow-y-auto p-1" role="listbox">
      <template v-for="(s, n) in shown" :key="s.title">
        <p v-if="s.title !== ''" class="px-1.5 pb-0.5 text-dimmed" :class="n === 0 ? '' : 'pt-1.5'" v-bind="part('section')">{{ s.title }}</p>
        <button
          v-for="i in s.items" :key="i.id" type="button" role="option" :aria-checked="current === i.id" :title="i.label"
          class="flex w-full min-w-0 items-center gap-1.5 rounded px-1.5 py-1 text-left hover:bg-elevated"
          :class="[marked === i.id ? 'bg-elevated/60' : '', current === i.id ? 'text-primary' : 'text-default']"
          :data-pick-at="marked === i.id ? '' : undefined" v-bind="part('item', i.id)" @click="emit('pick', i.id)"
        >
          <UIcon v-if="i.icon" :name="i.icon" class="shrink-0" /><span class="min-w-0 flex-1 truncate">{{ i.label }}</span>
          <span v-if="i.detail" class="shrink-0 text-dimmed">{{ i.detail }}</span>
          <span v-if="i.asks" class="inline-flex shrink-0 text-warning" role="img" :title="t('status.waiting')" :aria-label="t('status.waiting')" data-pick-asks><UIcon :name="ASKS_ICON" /></span>
          <UIcon v-else-if="i.working" name="i-lucide-loader-circle" class="shrink-0 animate-spin text-primary" :aria-label="t('status.working')" data-pick-working />
          <span v-if="(i.unread ?? 0) > 0" class="shrink-0 rounded bg-primary/20 px-1 text-default" data-pick-unread>{{ i.unread! >= 99 ? '99+' : i.unread }}</span>
          <span v-if="i.dot" class="size-1.5 shrink-0 rounded-full bg-primary" role="img" :title="dotHint" :aria-label="dotHint" data-pick-dot />
          <span v-else-if="i.dot === false" class="size-1.5 shrink-0" />
        </button>
      </template>
      <p v-if="rows.length === 0" class="px-1.5 py-0.5 text-dimmed" v-bind="part('none')">{{ t('model.none') }}</p>
    </div>
  </div>
</template>
