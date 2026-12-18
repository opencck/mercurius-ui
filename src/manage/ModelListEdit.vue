<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import { computed, ref } from 'vue';
import { modelParts } from '../app/dictation-models.js';
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import { MODEL_ID } from '../protocol/index.js';
import ModelCatalogInput from './ModelCatalogInput.vue';
import './words.js';

// One list of models of a category in the section «Модели»: its models in order, each with its provider and what the
// catalog says of it, «up», «down» and «remove»; «add» — a model of the catalog chosen with a search, or a name typed;
// «set as a list» under «more». Each change is a command /models of the owner of the agent, sent by the screen.
// spec: brief/client-app.md#раздел-модели (main repository)
const props = defineProps<{
  category: string;
  title: string;
  /** a line under the title: what the order means here, the model that answers now */
  hint?: string | undefined;
  models: { id: string; detail: string }[];
  disabled: boolean;
  catalog?: ((category: string, query: string) => Promise<{ id: string; detail: string }[]>) | undefined;
}>();
const emit = defineEmits<{ run: [command: string] }>();

const rows = computed(() => props.models.map((m, i) => ({ ...m, ...modelParts(m.id), at: i })));
const open = ref<'add' | 'set' | null>(null);
const value = ref('');
const bad = ref(false);

function toggle(what: 'add' | 'set'): void {
  open.value = open.value === what ? null : what;
  value.value = what === 'set' ? props.models.map(m => m.id).join(' ') : '';
  bad.value = false;
}

function move(action: 'up' | 'down' | 'remove', id: string): void {
  emit('run', `/models ${action} ${props.category} ${id}`);
}

/** the typed models, each a model reference: anything else is not made a command */
function typed(): string[] | null {
  const parts = value.value.split(/[\s,]+/).filter(p => p !== '');
  return parts.length > 0 && parts.every(p => MODEL_ID.test(p)) ? parts : null;
}

function submit(): void {
  const models = typed();
  if (models === null || (open.value === 'add' && models.length !== 1)) {
    bad.value = true;
    return;
  }
  emit('run', `/models ${open.value === 'add' ? 'add' : 'set'} ${props.category} ${models.join(' ')}`);
  open.value = null;
  value.value = '';
}
</script>

<template>
  <section class="flex flex-col gap-1" :aria-label="title" data-model-list-edit :data-category="category">
    <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
      <div class="min-w-0 flex-1">
        <h3 class="truncate text-sm font-medium text-highlighted">{{ title }}</h3>
        <p v-if="hint" class="truncate text-xs text-dimmed" data-model-list-hint>{{ hint }}</p>
      </div>
      <UButton size="xs" variant="soft" icon="i-lucide-plus" :disabled="disabled" :aria-expanded="open === 'add'" data-model-list-add @click="toggle('add')">
        {{ t('manage.list.add') }}
      </UButton>
      <UButton
        size="xs" variant="ghost" color="neutral" icon="i-lucide-list-ordered" :disabled="disabled" :aria-expanded="open === 'set'"
        :aria-label="t('manage.list.set')" :title="t('manage.list.set')" data-model-list-set @click="toggle('set')"
      />
    </div>
    <ModelCatalogInput
      v-if="open === 'add'" v-model="value" :category="category" :catalog="catalog" :label="t('manage.list.addLabel')"
      :placeholder="t('manage.list.addLabel')" :disabled="disabled" @submit="submit"
    />
    <form v-else-if="open === 'set'" class="flex flex-col gap-1" data-model-list-set-form @submit.prevent="submit">
      <span class="text-xs text-dimmed">{{ t('manage.list.setHint') }}</span>
      <div class="flex gap-2">
        <input
          v-model="value" type="text" autocomplete="off" spellcheck="false" :aria-label="t('manage.list.set')"
          class="min-w-0 flex-1 rounded border border-default bg-default px-2 py-1 text-sm" @input="bad = false"
        >
        <UButton type="submit" size="xs" :disabled="disabled || value.trim() === ''">{{ t('manage.run') }}</UButton>
      </div>
    </form>
    <p v-if="bad" class="text-xs text-error" role="alert">{{ t('manage.list.bad') }}</p>
    <ol class="flex flex-col" data-model-list-rows>
      <li
        v-for="r in rows" :key="r.id" class="flex min-w-0 items-center gap-2 rounded px-1.5 py-1 hover:bg-elevated/60"
        :data-model-row="r.id"
      >
        <span class="w-5 shrink-0 text-end text-xs text-dimmed tabular-nums">{{ r.at + 1 }}</span>
        <!-- narrow: the provider and the price under the name; wide: on its line -->
        <div class="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-2" :title="r.id">
          <span class="min-w-0 truncate text-sm">{{ r.name }}</span>
          <span class="min-w-0 truncate text-xs text-dimmed">{{ r.provider }}{{ r.detail === '' ? '' : ' · ' + r.detail }}</span>
        </div>
        <div class="flex shrink-0 items-center">
          <!-- a move the end of the list does not allow is not shown, its place is kept so the rows stay aligned -->
          <UButton
            size="xs" variant="ghost" color="neutral" icon="i-lucide-chevron-up" :class="r.at === 0 ? 'invisible' : ''" :disabled="disabled || r.at === 0"
            :aria-label="fill('manage.list.up', { model: r.id })" :title="t('manage.list.upShort')" data-model-up @click="move('up', r.id)"
          />
          <UButton
            size="xs" variant="ghost" color="neutral" icon="i-lucide-chevron-down" :class="r.at === rows.length - 1 ? 'invisible' : ''" :disabled="disabled || r.at === rows.length - 1"
            :aria-label="fill('manage.list.down', { model: r.id })" :title="t('manage.list.downShort')" data-model-down @click="move('down', r.id)"
          />
          <UButton
            size="xs" variant="ghost" color="error" icon="i-lucide-x" :disabled="disabled"
            :aria-label="fill('manage.list.remove', { model: r.id })" :title="t('manage.list.removeShort')" data-model-remove @click="move('remove', r.id)"
          />
        </div>
      </li>
      <li v-if="rows.length === 0" class="px-1.5 py-1 text-xs text-dimmed" data-model-list-empty>{{ t('manage.list.empty') }}</li>
    </ol>
  </section>
</template>
