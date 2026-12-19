<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import UPopover from '@nuxt/ui/components/Popover.vue';
import { computed, ref } from 'vue';
import PickList from '../components/PickList.vue';
import type { PickItem } from '../components/pick.js';
import { matchesParts } from '../chat/model-filter.js';

// Several values of a list as chips: each with its remove, «+» opens the list of the others with a search. With many
// chips a filter line narrows them. Nothing is changed here: the owner of the component hears `add` and `remove`.
// spec: brief/client-app.md#библиотека-компонентов-клиента (main repository)
const props = withDefaults(defineProps<{
  name: string;
  chosen: string[];
  /** what may be added; a chosen one is left out */
  items: PickItem[];
  placeholder: string;
  addLabel: string;
  /** a word for the remove of one chip, `{value}` in it */
  removeLabel: string;
  empty?: string;
  disabled?: boolean;
  /** chips shown before the filter line appears and the rest folds behind «more» */
  many?: number;
  /** a word for the folded chips, `{count}` in it */
  moreLabel?: string;
  lessLabel?: string;
}>(), { empty: '', disabled: false, many: 12, moreLabel: '+{count}', lessLabel: '−' });
const emit = defineEmits<{ add: [id: string]; remove: [id: string] }>();

const open = ref(false);
const filter = ref('');
const left = computed(() => props.items.filter(i => !props.chosen.includes(i.id)));
const all = ref(false);
const found = computed(() => props.chosen.filter(c => matchesParts(filter.value, c)));
/** a long list shows its first chips until it is unfolded or filtered */
const shown = computed(() => (all.value || filter.value !== '' ? found.value : found.value.slice(0, props.many * 2)));
const folded = computed(() => found.value.length - shown.value.length);

function add(id: string): void {
  open.value = false;
  emit('add', id);
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1.5" v-bind="{ ['data-' + name]: '' }">
    <label v-if="chosen.length > many" class="flex items-center gap-1.5 rounded border border-default px-2 py-1 text-xs text-muted">
      <UIcon name="i-lucide-filter" class="shrink-0" />
      <input v-model="filter" type="text" class="w-full min-w-0 bg-transparent text-default outline-none" :placeholder="placeholder" :aria-label="placeholder">
    </label>
    <div class="flex flex-wrap items-center gap-1">
      <span
        v-for="c in shown" :key="c" class="inline-flex max-w-full items-center gap-0.5 rounded bg-elevated py-0.5 ps-2 pe-0.5 text-xs"
        v-bind="{ ['data-' + name + '-chip']: c }"
      >
        <span class="truncate">{{ c }}</span>
        <button
          type="button" class="rounded p-0.5 text-dimmed hover:text-error disabled:opacity-50" :disabled="disabled"
          :aria-label="removeLabel.replace('{value}', c)" :title="removeLabel.replace('{value}', c)" v-bind="{ ['data-' + name + '-remove']: c }" @click="emit('remove', c)"
        >
          <UIcon name="i-lucide-x" class="size-3" />
        </button>
      </span>
      <button v-if="folded > 0" type="button" class="rounded px-1.5 py-0.5 text-xs text-primary hover:bg-elevated" v-bind="{ ['data-' + name + '-more']: '' }" @click="all = true">{{ moreLabel.replace('{count}', String(folded)) }}</button>
      <button v-else-if="all && filter === '' && chosen.length > many * 2" type="button" class="rounded px-1.5 py-0.5 text-xs text-dimmed hover:bg-elevated" @click="all = false">{{ lessLabel }}</button>
      <span v-if="chosen.length === 0 && empty" class="text-xs text-dimmed">{{ empty }}</span>
      <UPopover v-if="left.length > 0" v-model:open="open" :content="{ align: 'start', sideOffset: 4, collisionPadding: 8 }">
        <UButton size="xs" variant="soft" icon="i-lucide-plus" :disabled="disabled" v-bind="{ ['data-' + name + '-add']: '' }">{{ addLabel }}</UButton>
        <template #content>
          <PickList :name="name" :sections="[{ items: left }]" :placeholder="placeholder" @pick="add" />
        </template>
      </UPopover>
    </div>
  </div>
</template>
