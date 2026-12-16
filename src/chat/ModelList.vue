<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, ref, watch } from 'vue';
import { t } from '../i18n.js';
import type { ChatModels } from '../protocol/index.js';
import { matchesParts } from './model-filter.js';
import './words.js';

// What the menu of the model shows: a line to type parts of a name in, "Auto" as a mark with the model of the role,
// the models in one line each with their roles, and the efforts as one row of marks. Typing narrows the models (every
// part typed is in the name or in a role); the arrows move over them and Enter picks.
// spec: brief/models.md#модель-чата (main repository)
// spec: brief/models.md#усилие-чата (main repository)
const props = defineProps<{
  items: ChatModels['items'];
  choice: string | null;
  efforts: string[];
  effort: string | null;
  autoModel: string | null;
  autoEffort: string | null;
}>();
const emit = defineEmits<{ model: [model: string | null]; effort: [level: string | null] }>();

const query = ref('');
const at = ref(0);
const asked = computed(() => query.value.trim() !== '');
const found = computed(() => props.items.filter(m => matchesParts(query.value, `${m.model} ${m.roles.join(' ')}`)));
// the rows the keys walk over: "Auto" (no query) and the models found
const rows = computed<(string | null)[]>(() => [...(asked.value ? [] : [null]), ...found.value.map(m => m.model)]);
watch(query, () => {
  at.value = 0;
});

function key(e: KeyboardEvent): void {
  const n = rows.value.length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    at.value = n === 0 ? 0 : (at.value + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const row = rows.value[at.value];
    if (row !== undefined) {
      emit('model', row);
    }
  }
}
const row = 'flex w-full min-w-0 items-center gap-1.5 rounded px-1.5 py-0.5 text-left hover:bg-elevated';
const chip = 'inline-flex items-center rounded px-1.5 py-0.5 hover:bg-elevated';
</script>

<template>
  <div class="flex max-h-[min(var(--reka-popover-content-available-height,70vh),28rem)] w-80 max-w-[90vw] flex-col text-xs" data-model-list>
    <label class="flex shrink-0 items-center gap-1.5 border-b border-default px-2 py-1 text-muted">
      <UIcon name="i-lucide-search" class="shrink-0" />
      <input
        v-model="query" type="text" autofocus autocomplete="off" spellcheck="false"
        class="w-full min-w-0 bg-transparent text-default outline-none placeholder:text-dimmed"
        :placeholder="t('model.search')" :aria-label="t('model.search')" data-model-search @keydown="key"
      >
    </label>
    <div class="min-h-0 flex-1 overflow-y-auto p-1" role="listbox">
      <button
        v-if="!asked" type="button" role="option" :aria-checked="choice === null" :title="t('model.auto') + ' — ' + t('model.autoHint')"
        :class="[row, at === 0 ? 'bg-elevated/60' : '', choice === null ? 'text-primary' : 'text-default']" data-model-auto @click="emit('model', null)"
      >
        <UIcon name="i-lucide-sparkles" class="shrink-0" :aria-label="t('model.auto')" /><span class="truncate">{{ autoModel }}</span>
      </button>
      <button
        v-for="(m, i) in found" :key="m.model" type="button" role="option" :aria-checked="choice === m.model" :title="m.model"
        :class="[row, at === i + (asked ? 0 : 1) ? 'bg-elevated/60' : '', choice === m.model ? 'text-primary' : 'text-default']"
        :data-model-item="m.model" @click="emit('model', m.model)"
      >
        <span class="min-w-0 flex-1 truncate">{{ m.model }}</span><span class="shrink-0 text-dimmed">{{ m.roles.join(', ') }}</span>
      </button>
      <p v-if="found.length === 0" class="px-1.5 py-0.5 text-dimmed" data-model-none>{{ t('model.none') }}</p>
    </div>
    <div v-if="efforts.length > 0" class="flex shrink-0 flex-wrap items-center gap-0.5 border-t border-default px-2 py-1" role="radiogroup" :aria-label="t('effort')">
      <span class="mr-1 text-dimmed">{{ t('effort') }}</span>
      <button
        type="button" role="radio" :aria-checked="effort === null" :title="t('model.auto') + ' — ' + t('effort.autoHint')"
        :class="[chip, 'gap-1', effort === null ? 'bg-elevated text-primary' : 'text-muted']" data-effort-auto @click="emit('effort', null)"
      >
        <UIcon name="i-lucide-sparkles" class="shrink-0" :aria-label="t('model.auto')" />{{ autoEffort }}
      </button>
      <button
        v-for="level in efforts" :key="level" type="button" role="radio" :aria-checked="effort === level"
        :class="[chip, effort === level ? 'bg-elevated text-primary' : 'text-muted']" data-effort-item @click="emit('effort', level)"
      >
        {{ level }}
      </button>
    </div>
  </div>
</template>
