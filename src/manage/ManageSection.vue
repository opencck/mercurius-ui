<script setup lang="ts">
import UBadge from '@nuxt/ui/components/Badge.vue';
import UButton from '@nuxt/ui/components/Button.vue';
import { ref } from 'vue';
import ConfirmDialog from '../chat/ConfirmDialog.vue';
import ModelCatalogInput from './ModelCatalogInput.vue';
import { t } from '../i18n.js';
import { commandOf, type ManageAction, type ManageState, type ManageView } from '../protocol/index.js';
import './words.js';

// One management section as the server gave it: blocks of rows with their state and actions. An action with an
// input opens a field under it (a secret one hides what is typed and empties at once after sending); a dangerous one
// asks first. What to send is the server's command; the screen sends it.
// spec: brief/client-app.md#изменение-командой (main repository)
// spec: brief/client-app.md#секрет-набранный-в-приложении (main repository) — ввод секрета скрыт и не остаётся на экране
defineProps<{
  view: ManageView;
  disabled: boolean;
  /** the models of a category for an input of a model; none — the name is typed */
  catalog?: ((category: string, query: string) => Promise<{ id: string; detail: string }[]>) | undefined;
}>();
const emit = defineEmits<{ run: [command: string] }>();

/** the action whose field is open, by the place of its row */
const open = ref<{ key: string; action: ManageAction } | null>(null);
const value = ref('');
const asking = ref<ManageAction | null>(null);

const color = (s: ManageState): 'success' | 'error' | 'warning' | 'neutral' => (s === 'on' || s === 'running' ? 'success' : s === 'failed' ? 'error' : s === 'pending' ? 'warning' : 'neutral');

function choose(key: string, a: ManageAction): void {
  if (a.input !== null) {
    open.value = open.value?.key === key && open.value.action.id === a.id ? null : { key, action: a };
    value.value = '';
  } else if (a.danger) {
    asking.value = a;
  } else {
    emit('run', a.command);
  }
}

/** a dangerous action with an input: the command made of the input, waiting for the confirmation */
let typedCommand: string | null = null;

function submit(): void {
  const a = open.value?.action;
  if (a === undefined || value.value.trim() === '') {
    return;
  }
  const command = commandOf(a, value.value);
  // a secret does not stay on screen
  value.value = '';
  open.value = null;
  if (a.danger) {
    typedCommand = command;
    asking.value = a;
    return;
  }
  emit('run', command);
}

function confirmed(): void {
  const a = asking.value;
  const command = typedCommand ?? a?.command ?? null;
  asking.value = null;
  typedCommand = null;
  if (command !== null) {
    emit('run', command);
  }
}

function cancelled(): void {
  asking.value = null;
  typedCommand = null;
}
</script>

<template>
  <div class="flex flex-col gap-4" data-manage-section>
    <div v-if="view.actions.length > 0" class="flex flex-wrap gap-2">
      <UButton v-for="a in view.actions" :key="a.id" size="sm" :color="a.danger ? 'error' : 'primary'" variant="soft" :disabled="disabled" :data-manage-action="a.id" @click="choose('top', a)">{{ a.label }}</UButton>
    </div>
    <form v-if="open?.key === 'top'" class="flex flex-col gap-1" data-manage-input @submit.prevent="submit">
      <label class="text-xs text-muted" for="m-manage-top">{{ open.action.input!.label }}</label>
      <div class="flex gap-2">
        <textarea v-if="open.action.input!.kind === 'multiline'" id="m-manage-top" v-model="value" rows="4" class="min-w-0 flex-1 rounded border border-default bg-default p-2 text-sm" :placeholder="open.action.input!.placeholder" />
        <input v-else id="m-manage-top" v-model="value" :type="open.action.input!.kind === 'secret' ? 'password' : 'text'" autocomplete="off" class="min-w-0 flex-1 rounded border border-default bg-default px-2 py-1 text-sm" :placeholder="open.action.input!.placeholder">
        <UButton type="submit" size="sm" :disabled="disabled || value.trim() === ''">{{ t('manage.run') }}</UButton>
      </div>
      <p v-if="open.action.input!.kind === 'secret'" class="text-xs text-muted">{{ t('manage.secretNote') }}</p>
    </form>

    <section v-for="(b, i) in view.blocks" :key="i" class="flex flex-col gap-1" data-manage-block>
      <div class="flex items-center gap-2">
        <h3 class="text-sm font-medium text-highlighted">{{ b.title }}</h3>
        <UButton v-for="a in b.actions" :key="a.id" size="xs" variant="ghost" :color="a.danger ? 'error' : 'primary'" :disabled="disabled" :data-manage-action="a.id" @click="choose('b' + i, a)">{{ a.label }}</UButton>
      </div>
      <p v-if="b.rows.length === 0" class="text-xs text-muted">{{ t('manage.empty') }}</p>
      <ul class="divide-y divide-default rounded border border-default">
        <li v-for="(r, j) in b.rows" :key="j" class="flex flex-col gap-1 px-3 py-2" data-manage-row>
          <div class="flex flex-wrap items-center gap-2">
            <span class="min-w-0 truncate text-sm font-medium">{{ r.title }}</span>
            <UBadge v-if="r.state !== null" size="sm" variant="subtle" :color="color(r.state)" data-manage-state>{{ t('manage.state.' + r.state) }}</UBadge>
            <span class="flex-1" />
            <UButton v-for="a in r.actions" :key="a.id" size="xs" variant="outline" :color="a.danger ? 'error' : 'neutral'" :disabled="disabled" :data-manage-action="a.id" @click="choose('r' + i + '.' + j, a)">{{ a.label }}</UButton>
          </div>
          <p v-if="r.detail !== ''" class="text-xs break-words text-muted">{{ r.detail }}</p>
          <form v-if="open?.key === 'r' + i + '.' + j" class="flex gap-2" data-manage-input @submit.prevent="submit">
            <input v-model="value" :type="open.action.input!.kind === 'secret' ? 'password' : 'text'" autocomplete="off" :aria-label="open.action.input!.label" class="min-w-0 flex-1 rounded border border-default bg-default px-2 py-1 text-sm" :placeholder="open.action.input!.placeholder || open.action.input!.label">
            <UButton type="submit" size="xs" :disabled="disabled || value.trim() === ''">{{ t('manage.run') }}</UButton>
          </form>
        </li>
      </ul>
      <ModelCatalogInput
        v-if="open?.key === 'b' + i && open.action.input!.kind === 'model'" v-model="value" :category="open.action.input!.category ?? ''"
        :catalog="catalog" :label="open.action.input!.label" :placeholder="open.action.input!.placeholder" :disabled="disabled" @submit="submit"
      />
      <form v-else-if="open?.key === 'b' + i" class="flex gap-2" data-manage-input @submit.prevent="submit">
        <input v-model="value" :type="open.action.input!.kind === 'secret' ? 'password' : 'text'" autocomplete="off" :aria-label="open.action.input!.label" class="min-w-0 flex-1 rounded border border-default bg-default px-2 py-1 text-sm" :placeholder="open.action.input!.placeholder || open.action.input!.label">
        <UButton type="submit" size="xs" :disabled="disabled || value.trim() === ''">{{ t('manage.run') }}</UButton>
      </form>
    </section>

    <ConfirmDialog :open="asking !== null" :title="asking?.label ?? ''" :text="asking?.confirm || t('manage.sure')" :action="asking?.label ?? ''" danger @confirm="confirmed" @cancel="cancelled" />
  </div>
</template>
