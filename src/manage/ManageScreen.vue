<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import USelect from '@nuxt/ui/components/Select.vue';
import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import { personalChat, type Session } from '../app/session.js';
import MessageText from '../components/MessageText.js';
import { t } from '../i18n.js';
import { settingsView, type AgentSection, type ManageRead, type ManageView, type ModelsBoard as ModelsBoardData } from '../protocol/index.js';
import { own } from '../state/index.js';
import ManageSection from './ManageSection.vue';
import ModelsBoard from './ModelsBoard.vue';
import './words.js';

// Management from the client app: the settings, skills and MCP of a project, then the sections of the agent this
// member may open (the server names them in `app.hello`). Every change is a command the server made, sent to the
// member's own chat: the same code, rights, cards and journal as in a messenger; the answer of the agent shows under
// the section with the buttons of its card, and the section is read again.
// spec: brief/client-app.md#изменение-командой (main repository)
const props = defineProps<{
  session: Session;
  openLink: (url: string) => void;
  resolveImage?: (src: string) => string | null;
}>();

type Place = { key: string; label: string; read: ManageRead | 'settings' };

const agent = computed(() => props.session.agent.value);
const offered = computed(() => agent.value.features.includes('manage'));
const project = ref<number | 'none'>('none');
const projectId = computed(() => (project.value === 'none' ? null : project.value));
const projectItems = computed(() => [
  { label: t('manage.noProject'), value: 'none' as const },
  ...Object.values(agent.value.projects).sort((a, b) => a.name.localeCompare(b.name)).map(p => ({ label: p.name, value: p.id })),
]);

const places = computed<Place[]>(() => {
  const out: Place[] = [];
  const p = projectId.value;
  if (p !== null) {
    out.push({ key: 'project', label: t('manage.projectSettings'), read: { kind: 'project', project: p } });
    out.push({ key: 'p.skills', label: t('manage.skills'), read: { kind: 'skills', project: p } });
    out.push({ key: 'p.mcp', label: t('manage.mcp'), read: { kind: 'mcp', project: p } });
  }
  return out;
});
const agentPlaces = computed<Place[]>(() => agent.value.manage.map((s: AgentSection): Place => {
  const label = t('manage.' + s);
  if (s === 'settings') {
    return { key: 'a.settings', label, read: 'settings' };
  }
  if (s === 'skills' || s === 'mcp') {
    return { key: 'a.' + s, label, read: { kind: s, project: null } };
  }
  return { key: 'a.' + s, label, read: { kind: 'agent', section: s } };
}));
const all = computed(() => [...places.value, ...agentPlaces.value]);
const chosen = ref<string | null>(null);
const place = computed(() => all.value.find(p => p.key === chosen.value) ?? all.value[0] ?? null);

const view = shallowRef<ManageView | null>(null);
/** the section «Модели» of a server that gives it as data: tabs instead of blocks */
const board = shallowRef<ModelsBoardData | null>(null);
const boarded = (p: Place | null): boolean => p !== null && typeof p.read === 'object' && p.read.kind === 'agent' && p.read.section === 'models' && props.session.has('manage.models');
const error = ref('');
const loading = ref(false);
let reads = 0;

async function load(): Promise<void> {
  const p = place.value;
  const n = ++reads;
  error.value = '';
  if (p === null) {
    view.value = null;
    return;
  }
  loading.value = true;
  if (boarded(p)) {
    const read = await props.session.manageModels();
    if (n !== reads) {
      return;
    }
    loading.value = false;
    view.value = null;
    board.value = 'error' in read ? null : read;
    error.value = 'error' in read ? read.error : '';
    return;
  }
  board.value = null;
  const got = p.read === 'settings'
    ? await props.session.settings().then(s => ('error' in s ? s : settingsView(s, t)))
    : await props.session.manage(p.read);
  if (n !== reads) {
    return;
  }
  loading.value = false;
  if ('error' in got) {
    view.value = null;
    error.value = got.error;
  } else {
    view.value = got;
  }
}

watch(() => place.value?.key, () => void load());
onMounted(() => {
  void load();
  if (personal.value !== null) {
    void props.session.open(personal.value);
  }
});

// --- running a command and showing the answer

const personal = computed(() => (agent.value.member === null ? null : personalChat(agent.value.member.id)));
const messages = computed(() => (personal.value === null ? [] : own(agent.value.conversations, personal.value)?.messages ?? []));
/** the messages of the own chat before the command was sent; the first answer after it is the agent's answer */
const before = shallowRef<Set<string> | null>(null);
const notSent = ref(false);
const pane = ref<HTMLElement | null>(null);
const answer = computed(() => {
  const seen = before.value;
  return seen === null ? null : messages.value.find(m => m.author !== 'person' && !seen.has(m.id)) ?? null;
});
const waiting = computed(() => before.value !== null && answer.value === null);

async function run(command: string): Promise<void> {
  const chat = personal.value;
  if (chat === null) {
    return;
  }
  notSent.value = false;
  before.value = new Set(messages.value.map(m => m.id));
  // the answer shows at the top of the section
  pane.value?.scrollTo({ top: 0 });
  const sent = await props.session.send(chat, command);
  if (!sent) {
    before.value = null;
    notSent.value = true;
  }
}

// the agent answered: what the section shows may have changed
watch(answer, (a) => {
  if (a !== null) {
    void load();
  }
});
</script>

<template>
  <div class="flex min-h-0 min-w-0 flex-1 flex-col sm:flex-row" data-manage-screen>
    <nav class="flex shrink-0 flex-col gap-1 border-b border-default p-2 sm:w-60 sm:border-e sm:border-b-0" :aria-label="t('manage.title')">
      <USelect v-model="project" :items="projectItems" size="sm" class="w-full" :aria-label="t('manage.project')" data-manage-project />
      <div class="flex gap-1 overflow-x-auto sm:flex-col sm:overflow-visible">
        <button
          v-for="p in places" :key="p.key" type="button" class="shrink-0 rounded px-2 py-1 text-start text-sm"
          :class="place?.key === p.key ? 'bg-elevated font-medium' : 'text-muted hover:bg-elevated'" :data-manage-place="p.key" @click="chosen = p.key"
        >
          {{ p.label }}
        </button>
        <p v-if="agentPlaces.length > 0" class="hidden px-2 pt-3 text-xs text-dimmed uppercase sm:block">{{ t('manage.agent') }}</p>
        <button
          v-for="p in agentPlaces" :key="p.key" type="button" class="shrink-0 rounded px-2 py-1 text-start text-sm"
          :class="place?.key === p.key ? 'bg-elevated font-medium' : 'text-muted hover:bg-elevated'" :data-manage-place="p.key" @click="chosen = p.key"
        >
          {{ p.label }}
        </button>
      </div>
    </nav>

    <main ref="pane" class="min-h-0 min-w-0 flex-1 overflow-y-auto p-4">
      <p v-if="!offered" class="text-sm text-muted" data-manage-old>{{ t('manage.old') }}</p>
      <template v-else-if="place !== null">
        <div class="mb-3 flex items-center gap-2">
          <h2 class="min-w-0 flex-1 truncate text-base font-semibold text-highlighted">{{ view?.title || place.label }}</h2>
          <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-refresh-cw" :aria-label="t('manage.reload')" :loading="loading" @click="load" />
        </div>
        <!-- the answer above the section: a long list must not hide it -->
        <div v-if="waiting || answer !== null || notSent" class="mb-4 max-h-64 overflow-y-auto rounded border border-default p-3" aria-live="polite" data-manage-answer>
          <p class="mb-1 text-xs text-muted">{{ t('manage.answer') }}</p>
          <p v-if="notSent" class="text-sm text-error">{{ t('manage.notSent') }}</p>
          <p v-else-if="waiting" class="text-sm text-muted">{{ t('manage.waiting') }}</p>
          <template v-else-if="answer !== null">
            <MessageText :text="answer.text" :open-link="openLink" :resolve-image="resolveImage ?? (() => null)" />
            <div v-if="answer.buttons.length > 0" class="mt-2 flex flex-wrap gap-1">
              <template v-for="(line, r) in answer.buttons" :key="r">
                <UButton v-for="(b, j) in line" :key="j" size="xs" color="secondary" variant="outline" :disabled="agent.connection !== 'online'" data-manage-card-button @click="session.press(answer.id, b.data)">{{ b.text }}</UButton>
              </template>
            </div>
          </template>
        </div>
        <p v-if="error !== ''" class="rounded bg-error/10 px-3 py-2 text-sm text-error" role="alert" data-manage-error>{{ error }}</p>
        <ModelsBoard v-else-if="board !== null && boarded(place)" :board="board" :disabled="agent.connection !== 'online' || waiting" :catalog="session.modelCatalog" @run="run" />
        <p v-else-if="view === null" class="text-sm text-muted">{{ t('manage.loading') }}</p>
        <ManageSection v-else :view="view" :disabled="agent.connection !== 'online' || waiting" :catalog="session.modelCatalog" @run="run" />
      </template>
      <p v-else class="text-sm text-muted">{{ t('manage.empty') }}</p>
    </main>
  </div>
</template>
