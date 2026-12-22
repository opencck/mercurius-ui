<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import USelect from '@nuxt/ui/components/Select.vue';
import USwitch from '@nuxt/ui/components/Switch.vue';
import { computed, ref, watch } from 'vue';
import { modelParts } from '../app/dictation-models.js';
import { fill } from '../chat/words.js';
import ModelPick from '../components/ModelPick.vue';
import { t } from '../i18n.js';
import type { ModelsBoard } from '../protocol/index.js';
import ModelListEdit from './ModelListEdit.vue';
import './words.js';
import '../chat/words.js';

// The section «Модели» of the management: the models of the agent in tabs by category, compact as the settings of the
// client. Text — its three roles, each with the model that answers now, the fallback models and those of the next message
// suggestion; speech — the list of the dictation and the
// model of a live conversation with its voices; voice — the voice of the answers first; then the other categories and
// the history. A wide screen shows the tabs in a row, a narrow one a list to choose from. What is changed is a command
// of the owner of the agent; the screen sends it and reads the section again when the agent answers.
// spec: brief/client-app.md#раздел-модели (main repository)
const props = defineProps<{
  board: ModelsBoard;
  disabled: boolean;
  catalog?: ((category: string, query: string) => Promise<{ id: string; detail: string }[]>) | undefined;
}>();
const emit = defineEmits<{ run: [command: string] }>();

type Tab = { id: string; lists: string[]; icon: string };
const TABS: Tab[] = [
  { id: 'text', lists: ['main', 'strong', 'cheap', 'fallback', 'suggest'], icon: 'i-lucide-message-square-text' },
  { id: 'speech', lists: ['speech'], icon: 'i-lucide-ear' },
  { id: 'voice', lists: ['voice'], icon: 'i-lucide-volume-2' },
  { id: 'vision', lists: ['vision'], icon: 'i-lucide-eye' },
  { id: 'image', lists: ['image'], icon: 'i-lucide-image' },
  { id: 'video', lists: ['video'], icon: 'i-lucide-clapperboard' },
  { id: 'film', lists: ['film'], icon: 'i-lucide-film' },
  { id: 'search', lists: ['search'], icon: 'i-lucide-globe' },
  { id: 'sleep', lists: ['sleep'], icon: 'i-lucide-moon' },
];
const HISTORY = 'history';

const known = computed(() => new Set(props.board.categories.map(c => c.category)));
const tabs = computed<Tab[]>(() => {
  const named = new Set(TABS.flatMap(x => x.lists));
  return [
    ...TABS.filter(x => x.lists.some(l => known.value.has(l))),
    // a category this client does not know yet still gets its tab
    ...props.board.categories.filter(c => !named.has(c.category)).map(c => ({ id: c.category, lists: [c.category], icon: 'i-lucide-box' })),
    ...(props.board.history.length > 0 ? [{ id: HISTORY, lists: [], icon: 'i-lucide-history' }] : []),
  ];
});
const tab = ref('text');
watch(tabs, (now) => {
  if (!now.some(x => x.id === tab.value)) {
    tab.value = now[0]?.id ?? 'text';
  }
}, { immediate: true });
const current = computed(() => tabs.value.find(x => x.id === tab.value) ?? null);
const label = (id: string): string => {
  const key = 'manage.tab.' + id;
  return t(key) === key ? id : t(key);
};
const options = computed(() => tabs.value.map(x => ({ label: label(x.id), value: x.id, icon: x.icon })));

const lists = computed(() => (current.value?.lists ?? []).flatMap(l => props.board.categories.filter(c => c.category === l)));
const roleOf = (category: string): string | null => props.board.roles.find(r => r.role === category)?.model ?? null;
function hintOf(category: string): string | undefined {
  const now = roleOf(category);
  if (now !== null) {
    const { name, provider } = modelParts(now);
    return fill('manage.list.now', { model: `${name} · ${provider}` });
  }
  const key = 'manage.list.hint.' + category;
  return t(key) === key ? undefined : t(key);
}
const titleOf = (category: string): string => {
  const key = 'manage.list.' + category;
  return t(key) === key ? category : t(key);
};

// a live conversation: the model named for it, else the agent's choice; whether the voices are told apart
const talk = computed(() => props.board.talk);
const talkItems = computed(() => (talk.value?.options ?? []).map((id) => {
  const { name, provider } = modelParts(id);
  return { id, label: name, detail: provider, icon: 'i-lucide-audio-lines' };
}));
const talkAuto = computed(() => {
  const now = talk.value?.now ?? null;
  if (now === null) {
    return undefined;
  }
  const { name, provider } = modelParts(now);
  return `${name} · ${provider}`;
});
function chooseTalk(id: string): void {
  emit('run', id === '' ? '/set MEDIA_SPEECH_STREAM_MODEL' : `/set MEDIA_SPEECH_STREAM_MODEL ${id}`);
}
function speakers(on: boolean): void {
  emit('run', `/set MEDIA_SPEAKERS ${on ? 'on' : 'off'}`);
}

const date = (at: number): string => new Date(at * 1000).toISOString().slice(0, 16).replace('T', ' ');
</script>

<template>
  <div class="flex flex-col gap-3" data-models-board>
    <!-- a narrow screen: the tabs as a list to choose from -->
    <USelect
      v-model="tab" :items="options" size="sm" class="w-full sm:hidden" :icon="current?.icon"
      :aria-label="t('manage.tabs')" data-models-tab-select
    />
    <div class="hidden flex-wrap items-center gap-0.5 border-b border-default pb-1 sm:flex" role="tablist" :aria-label="t('manage.tabs')" data-models-tabs>
      <button
        v-for="x in tabs" :key="x.id" type="button" role="tab" :aria-selected="tab === x.id"
        class="inline-flex items-center gap-1 rounded px-2 py-1 text-xs"
        :class="tab === x.id ? 'bg-elevated text-primary' : 'text-muted hover:bg-elevated'" :data-models-tab="x.id" @click="tab = x.id"
      >
        <UIcon :name="x.icon" class="shrink-0" /><span>{{ label(x.id) }}</span>
        <span v-if="x.lists.length === 1" class="text-dimmed tabular-nums">{{ board.categories.find(c => c.category === x.lists[0])?.models.length ?? 0 }}</span>
      </button>
    </div>

    <div role="tabpanel" class="flex max-w-3xl flex-col gap-5" :data-models-panel="tab">
      <template v-if="tab === 'history'">
        <ol class="flex flex-col" data-models-history>
          <li v-for="h in board.history" :key="h.id" class="flex min-w-0 items-center gap-2 rounded px-1.5 py-1 hover:bg-elevated/60">
            <div class="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-2">
              <span class="min-w-0 truncate text-sm">#{{ h.id }} {{ titleOf(h.role) }} → {{ h.model }}</span>
              <span class="shrink-0 text-xs text-dimmed">{{ date(h.at) }} UTC</span>
            </div>
            <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-undo-2" :disabled="disabled" data-models-rollback @click="emit('run', `/models rollback ${h.id}`)">
              {{ t('manage.history.rollback') }}
            </UButton>
          </li>
        </ol>
      </template>
      <template v-else>
        <ModelListEdit
          v-for="c in lists" :key="c.category" :category="c.category" :title="titleOf(c.category)" :hint="hintOf(c.category)"
          :models="c.models" :disabled="disabled" :catalog="catalog" @run="emit('run', $event)"
        />
        <section v-if="tab === 'speech' && talk !== null" class="flex flex-col gap-2" :aria-label="t('manage.talk.title')" data-models-talk>
          <div>
            <h3 class="text-sm font-medium text-highlighted">{{ t('manage.talk.title') }}</h3>
            <p class="text-xs text-dimmed">{{ t('manage.talk.hint') }}</p>
          </div>
          <div class="flex flex-col gap-2 sm:flex-row sm:items-end sm:gap-4">
            <ModelPick
              class="min-w-0 sm:max-w-sm sm:flex-1" name="talk-model" :label="t('manage.talk.model')" :auto="t('manage.talk.auto')" :auto-detail="talkAuto"
              :items="talkItems" :value="talk.choice ?? ''" :missing="t('voice.settings.missing')" :placeholder="t('model.search')" @choose="chooseTalk"
            />
            <label class="flex h-8 items-center gap-2 text-xs text-muted" data-models-speakers>
              <USwitch :model-value="talk.speakers" size="sm" :disabled="disabled" :aria-label="t('manage.talk.speakers')" @update:model-value="speakers" />
              <span>{{ t('manage.talk.speakers') }}</span>
            </label>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>
