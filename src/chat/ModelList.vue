<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, ref, watch } from 'vue';
import { t } from '../i18n.js';
import { TEXT_CATEGORY, type ChatModelCategory, type ChatModels } from '../protocol/index.js';
import { matchesParts } from './model-filter.js';
import './words.js';

// What the menu of the model shows: a line to type parts of a name in, "Auto" as a mark with the model of the role,
// the models in one line each with their roles, and the efforts as one row of marks. Typing narrows the models (every
// part typed is in the name or in a role); the arrows move over them and Enter picks.
// spec: brief/models.md#модель-чата (main repository)
// spec: brief/models.md#усилие-чата (main repository)
// spec: brief/models.md#модель-чата-по-категориям (main repository) — a row of categories over the list: text first,
//      then each other category that has a model; the effort belongs to text only
const props = defineProps<{
  items: ChatModels['items'];
  choice: string | null;
  efforts: string[];
  effort: string | null;
  autoModel: string | null;
  autoEffort: string | null;
  /** the other categories of models; none — only the text ones are chosen */
  categories?: ChatModelCategory[];
}>();
const emit = defineEmits<{ model: [model: string | null]; effort: [level: string | null]; category: [category: string, model: string | null] }>();

const ICONS: Record<string, string> = {
  text: 'i-lucide-message-square-text', vision: 'i-lucide-eye', speech: 'i-lucide-ear', voice: 'i-lucide-volume-2',
  image: 'i-lucide-image', video: 'i-lucide-clapperboard', film: 'i-lucide-film',
};
const tab = ref(TEXT_CATEGORY);
const others = computed(() => props.categories ?? []);
const other = computed(() => others.value.find(c => c.category === tab.value) ?? null);
// a category gone from the list: back to text
watch(others, (now) => {
  if (tab.value !== TEXT_CATEGORY && !now.some(c => c.category === tab.value)) {
    tab.value = TEXT_CATEGORY;
  }
});
/** the rows of the tab: the text models with their roles, or the models of another category */
const shown = computed<ChatModels['items']>(() => (other.value === null ? props.items : other.value.items.map(model => ({ model, roles: [] }))));
const chosen = computed(() => (other.value === null ? props.choice : other.value.choice));
function pick(model: string | null): void {
  if (other.value === null) {
    emit('model', model);
  } else {
    emit('category', other.value.category, model);
  }
}

const query = ref('');
const at = ref(0);
const asked = computed(() => query.value.trim() !== '');
const found = computed(() => shown.value.filter(m => matchesParts(query.value, `${m.model} ${m.roles.join(' ')}`)));
// the rows the keys walk over: "Auto" (no query) and the models found
const rows = computed<(string | null)[]>(() => [...(asked.value ? [] : [null]), ...found.value.map(m => m.model)]);
watch([query, tab], () => {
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
      pick(row);
    }
  }
}
const row = 'flex w-full min-w-0 items-center gap-1.5 rounded px-1.5 py-0.5 text-left hover:bg-elevated';
const chip = 'inline-flex items-center rounded px-1.5 py-0.5 hover:bg-elevated';
</script>

<template>
  <div class="flex max-h-[min(var(--reka-popover-content-available-height,70vh),28rem)] w-80 max-w-[90vw] flex-col text-xs" data-model-list>
    <div v-if="others.length > 0" class="flex shrink-0 flex-wrap items-center gap-0.5 border-b border-default px-1 py-1" role="tablist" :aria-label="t('model.categories')" data-model-categories>
      <button
        v-for="c in [TEXT_CATEGORY, ...others.map(o => o.category)]" :key="c" type="button" role="tab" :aria-selected="tab === c" :title="t('model.category.' + c)"
        :class="[chip, 'gap-1', tab === c ? 'bg-elevated text-primary' : 'text-muted']" :data-model-category="c" @click="tab = c"
      >
        <UIcon :name="ICONS[c] ?? 'i-lucide-box'" class="shrink-0" /><span>{{ t('model.category.' + c) }}</span>
        <span v-if="c !== TEXT_CATEGORY && others.find(o => o.category === c)?.choice != null" class="size-1.5 rounded-full bg-primary" :aria-label="t('model.chosen')" />
      </button>
    </div>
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
        v-if="!asked" type="button" role="option" :aria-checked="chosen === null" :title="t('model.auto') + ' — ' + t(other === null ? 'model.autoHint' : 'model.autoList')"
        :class="[row, at === 0 ? 'bg-elevated/60' : '', chosen === null ? 'text-primary' : 'text-default']" data-model-auto @click="pick(null)"
      >
        <UIcon name="i-lucide-sparkles" class="shrink-0" :aria-label="t('model.auto')" /><span class="truncate">{{ other === null ? autoModel : (other.items[0] ?? t('model.autoList')) }}</span>
      </button>
      <button
        v-for="(m, i) in found" :key="m.model" type="button" role="option" :aria-checked="chosen === m.model" :title="m.model"
        :class="[row, at === i + (asked ? 0 : 1) ? 'bg-elevated/60' : '', chosen === m.model ? 'text-primary' : 'text-default']"
        :data-model-item="m.model" @click="pick(m.model)"
      >
        <span class="min-w-0 flex-1 truncate">{{ m.model }}</span><span class="shrink-0 text-dimmed">{{ m.roles.join(', ') }}</span>
      </button>
      <p v-if="found.length === 0" class="px-1.5 py-0.5 text-dimmed" data-model-none>{{ t('model.none') }}</p>
    </div>
    <div v-if="efforts.length > 0 && other === null" class="flex shrink-0 flex-wrap items-center gap-0.5 border-t border-default px-2 py-1" role="radiogroup" :aria-label="t('effort')">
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
