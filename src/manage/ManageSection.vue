<script setup lang="ts">
import UBadge from '@nuxt/ui/components/Badge.vue';
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import USwitch from '@nuxt/ui/components/Switch.vue';
import { computed, ref, watch } from 'vue';
import { matchesParts } from '../chat/model-filter.js';
import RowMenu from '../kit/RowMenu.vue';
import SearchField from '../kit/SearchField.vue';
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
const props = defineProps<{
  view: ManageView;
  disabled: boolean;
  /** what the search starts with: what the search of the management found */
  query?: string;
  /** the models of a category for an input of a model; none — the name is typed */
  /** a skill opens beside the section; without it «Show» is a command whose answer the agent sends */
  opensSkills?: boolean;
  /** a skill is switched at once; without it the switch is a command whose answer the agent sends */
  turnsSkills?: boolean;
  catalog?: ((category: string, query: string) => Promise<{ id: string; detail: string }[]>) | undefined;
}>();
const emit = defineEmits<{ run: [command: string]; skill: [name: string]; turn: [name: string, on: boolean] }>();

/** the action whose field is open, by the place of its row */
const open = ref<{ key: string; action: ManageAction } | null>(null);
const value = ref('');
const asking = ref<ManageAction | null>(null);

// a row keeps one main control: a switch where its actions turn one thing on and off, else its first plain action;
// the rest wait behind «⋯». A long section gets a search over the titles and the words of its rows.
// spec: brief/client-app.md#разделы-управления (main repository)
const TOGGLES = ['skill', 'mcp', 'mirror'];
const toggleOf = (actions: ManageAction[]): ManageAction | null => actions.find(a => a.input === null && !a.danger && TOGGLES.some(t => a.id === t + '_on' || a.id === t + '_off')) ?? null;
const mainOf = (actions: ManageAction[]): ManageAction | null => (toggleOf(actions) !== null ? actions.find(a => a.id === 'skill_show') ?? null : actions.find(a => !a.danger) ?? null);
/** what a switch was turned to, until the section is read again: it moves under the finger, not after the server */
const turned = ref<Record<string, boolean>>({});
watch(() => props.view, () => {
  turned.value = {};
});
const isOn = (key: string, a: ManageAction): boolean => turned.value[key] ?? a.id.endsWith('_off');
function toggle(key: string, title: string, a: ManageAction): void {
  if (props.turnsSkills === true && a.id.startsWith('skill_')) {
    // spec: brief/skills-mcp.md#включение-и-выключение-скилла (main repository)
    const on = !isOn(key, a);
    turned.value = { ...turned.value, [key]: on };
    emit('turn', title, on);
  } else {
    choose(key, a);
  }
}
const restOf = (actions: ManageAction[]): ManageAction[] => {
  const keep = [toggleOf(actions), mainOf(actions)];
  return actions.filter(a => !keep.includes(a));
};
const search = ref(props.query ?? '');
const rowCount = computed(() => props.view.blocks.reduce((n, b) => n + b.rows.length, 0));
const blocks = computed(() => props.view.blocks.map((b, i) => ({ ...b, at: i, shown: b.rows.map((r, j) => ({ ...r, at: j })).filter(r => matchesParts(search.value, `${r.title} ${r.detail}`)) })));
const folded = ref<Record<number, boolean>>({});
function act(key: string, title: string, actions: ManageAction[], id: string): void {
  const a = actions.find(x => x.id === id);
  if (a !== undefined && a.id === 'skill_show' && props.opensSkills === true) {
    // spec: brief/client-app.md#просмотр-скилла (main repository)
    emit('skill', title);
  } else if (a !== undefined) {
    choose(key, a);
  }
}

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

    <SearchField v-if="rowCount > 6 || search !== ''" v-model="search" name="manage-filter" :placeholder="t('manage.find')" />
    <p v-if="search !== '' && blocks.every(b => b.shown.length === 0)" class="text-xs text-muted">{{ t('manage.nothing') }}</p>

    <section v-for="b in blocks" v-show="search === '' || b.shown.length > 0" :key="b.at" class="flex flex-col gap-1" data-manage-block>
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <button
          type="button" class="flex min-w-0 items-center gap-1 text-sm font-medium text-highlighted" :aria-expanded="!folded[b.at]"
          @click="folded[b.at] = !folded[b.at]"
        >
          <UIcon :name="folded[b.at] ? 'i-lucide-chevron-right' : 'i-lucide-chevron-down'" class="shrink-0 text-dimmed" />
          <span class="truncate">{{ b.title }}</span>
          <span class="text-xs font-normal text-dimmed tabular-nums">{{ b.rows.length }}</span>
        </button>
        <span class="flex-1" />
        <UButton
          v-for="a in b.actions" :key="a.id" size="xs" variant="soft" :icon="a.input !== null ? 'i-lucide-plus' : undefined" :color="a.danger ? 'error' : 'primary'"
          :disabled="disabled" :data-manage-action="a.id" @click="choose('b' + b.at, a)"
        >
          {{ a.label }}
        </UButton>
      </div>
      <ModelCatalogInput
        v-if="open?.key === 'b' + b.at && open.action.input!.kind === 'model'" v-model="value" :category="open.action.input!.category ?? ''"
        :catalog="catalog" :label="open.action.input!.label" :placeholder="open.action.input!.placeholder" :disabled="disabled" @submit="submit"
      />
      <form v-else-if="open?.key === 'b' + b.at" class="flex gap-2" data-manage-input @submit.prevent="submit">
        <input v-model="value" :type="open.action.input!.kind === 'secret' ? 'password' : 'text'" autocomplete="off" :aria-label="open.action.input!.label" class="min-w-0 flex-1 rounded border border-default bg-default px-2 py-1 text-sm" :placeholder="open.action.input!.placeholder || open.action.input!.label">
        <UButton type="submit" size="xs" :disabled="disabled || value.trim() === ''">{{ t('manage.run') }}</UButton>
      </form>
      <template v-if="!folded[b.at]">
        <p v-if="b.rows.length === 0" class="text-xs text-muted">{{ t('manage.empty') }}</p>
        <ul v-else class="flex flex-col">
          <li v-for="r in b.shown" :key="r.at" class="flex flex-col gap-1 rounded px-2 py-1.5 hover:bg-elevated/50" data-manage-row>
            <div class="flex min-w-0 items-center gap-2">
              <div class="flex min-w-0 flex-1 flex-col">
                <div class="flex min-w-0 items-center gap-2">
                  <span class="min-w-0 truncate text-sm">{{ r.title }}</span>
                  <UBadge v-if="r.state !== null && toggleOf(r.actions) === null" size="sm" variant="subtle" :color="color(r.state)" data-manage-state>{{ t('manage.state.' + r.state) }}</UBadge>
                </div>
                <p v-if="r.detail !== ''" class="line-clamp-2 text-xs break-words text-dimmed" :title="r.detail">{{ r.detail }}</p>
              </div>
              <USwitch
                v-if="toggleOf(r.actions) !== null" :model-value="isOn('r' + b.at + '.' + r.at, toggleOf(r.actions)!)" size="sm" :disabled="disabled"
                :aria-label="toggleOf(r.actions)!.label + ': ' + r.title" :data-manage-action="toggleOf(r.actions)!.id" @update:model-value="toggle('r' + b.at + '.' + r.at, r.title, toggleOf(r.actions)!)"
              />
              <UButton
                v-if="mainOf(r.actions) !== null" size="xs" variant="ghost" color="neutral" :disabled="disabled" :data-manage-action="mainOf(r.actions)!.id"
                @click="act('r' + b.at + '.' + r.at, r.title, r.actions, mainOf(r.actions)!.id)"
              >
                {{ mainOf(r.actions)!.label }}
              </UButton>
              <RowMenu
                :label="t('manage.more')" :disabled="disabled" :actions="restOf(r.actions).map(a => ({ id: a.id, label: a.label, danger: a.danger }))"
                @act="act('r' + b.at + '.' + r.at, r.title, r.actions, $event)"
              />
            </div>
            <form v-if="open?.key === 'r' + b.at + '.' + r.at" class="flex gap-2" data-manage-input @submit.prevent="submit">
              <input v-model="value" :type="open.action.input!.kind === 'secret' ? 'password' : 'text'" autocomplete="off" :aria-label="open.action.input!.label" class="min-w-0 flex-1 rounded border border-default bg-default px-2 py-1 text-sm" :placeholder="open.action.input!.placeholder || open.action.input!.label">
              <UButton type="submit" size="xs" :disabled="disabled || value.trim() === ''">{{ t('manage.run') }}</UButton>
            </form>
          </li>
        </ul>
      </template>
    </section>

    <ConfirmDialog :open="asking !== null" :title="asking?.label ?? ''" :text="asking?.confirm || t('manage.sure')" :action="asking?.label ?? ''" danger @confirm="confirmed" @cancel="cancelled" />
  </div>
</template>
