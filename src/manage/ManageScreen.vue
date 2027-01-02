<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import UModal from '@nuxt/ui/components/Modal.vue';
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { useHotkeys } from '../app/hotkeys.js';
import { useMedia } from '../app/media.js';
import { createPlace, type PlaceStore } from '../app/place.js';
import { personalChat, type Session } from '../app/session.js';
import { useRunLinks } from '../app/run-links.js';
import { createViewer, partTarget } from '../app/viewer.js';
import MessageText from '../components/MessageText.js';
import PickList from '../components/PickList.vue';
import type { PickSection } from '../components/pick.js';
import { currentLang, t } from '../i18n.js';
import PickButton from '../kit/PickButton.vue';
import { settingsView, type AgentSection, type ManageRead, type ManageView, type ModelsBoard as ModelsBoardData, type ProjectPage } from '../protocol/index.js';
import { defaultStorage } from '../settings/index.js';
import { own } from '../state/index.js';
import ManageSection from './ManageSection.vue';
import HotkeysSection from './HotkeysSection.vue';
import ModelsBoard from './ModelsBoard.vue';
import ProjectSettings from './ProjectSettings.vue';
import DaemonsList from '../daemons/DaemonsList.vue';
import SubagentsList from '../subagents/SubagentsList.vue';
import MachinesList from '../machines/MachinesList.vue';
import ViewerPanel from '../viewer/ViewerPanel.vue';
import '../subagents/words.js';
import '../machines/words.js';
import '../daemons/words.js';
import './hotkeys-words.js';
import './words.js';

// Management from the client app, in two groups: the project — chosen in the head of its group, the same project as
// the chat view and the console view show (one place on the device) — with its settings, skills and MCP; then the
// sections of the agent this member may open (the server names them in `app.hello`). The section open is kept on the
// device too. A search over the sections, the projects and the settings of the agent opens what was found (a key of the device).
// A change is made in place where the server takes it (`project.edit`), else it is a command the server made, sent
// to the member's own chat: the same code, rights, cards and journal as in a messenger; the answer of the agent shows
// over the section with the buttons of its card, and the section is read again.
// spec: brief/client-app.md#изменение-командой (main repository)
// spec: brief/client-app.md#разделы-управления (main repository)
const props = defineProps<{
  session: Session;
  openLink: (url: string) => void;
  resolveImage?: (src: string) => string | null;
  /** the place on the device shared with the chat view and the console view */
  placeStore?: PlaceStore;
}>();

type Place = { key: string; label: string; icon: string; group: 'project' | 'agent' | 'device'; read: ManageRead | 'settings' | 'daemons' | 'subagents' | 'machines' | 'hotkeys' };

const SECTION_KEY = 'mercurius.manage';
const storage = defaultStorage();
const placeStore = props.placeStore ?? createPlace();
const agent = computed(() => props.session.agent.value);
const offered = computed(() => agent.value.features.includes('manage'));
const known = (id: number | null): number | null => (id !== null && Object.hasOwn(agent.value.projects, id) ? id : null);
const projectId = ref<number | null>(placeStore.get().project);
// a project gone (or not yet known) is none: the list of projects comes after the hello
watch(() => agent.value.projects, () => {
  if (projectId.value !== null && Object.keys(agent.value.projects).length > 0 && known(projectId.value) === null) {
    projectId.value = null;
  }
});
/** chooses the project here and for the chat and the console views */
function chooseProject(value: string): void {
  const id = value === '' ? null : Number(value);
  projectId.value = id;
  const now = placeStore.get();
  const inIt = now.shown?.kind === 'chat' && own(agent.value.chats, now.shown.id)?.project === id;
  placeStore.set({ shown: inIt ? now.shown : id === null ? null : { kind: 'project', id }, project: id });
  if (chosen.value?.startsWith('p.') === true && id === null) {
    chosen.value = null;
  }
}
const projectItems = computed(() => Object.values(agent.value.projects).sort((a, b) => a.name.localeCompare(b.name))
  .map(p => ({ id: String(p.id), label: p.name, icon: 'i-lucide-folder' })));

const ICONS: Record<string, string> = {
  settings: 'i-lucide-sliders-horizontal', members: 'i-lucide-users', machines: 'i-lucide-monitor-smartphone', jobs: 'i-lucide-calendar-clock',
  models: 'i-lucide-cpu', spend: 'i-lucide-wallet', modules: 'i-lucide-blocks', keys: 'i-lucide-key-round', version: 'i-lucide-info',
  skills: 'i-lucide-book-open', mcp: 'i-lucide-plug',
};
const places = computed<Place[]>(() => {
  const p = projectId.value;
  return p === null ? [] : [
    { key: 'p.project', label: t('manage.projectPart'), icon: 'i-lucide-sliders-horizontal', group: 'project', read: { kind: 'project', project: p } },
    // the server reads them for who has the section of the agent
    ...(agent.value.manage.includes('skills') ? [{ key: 'p.skills', label: t('manage.skills'), icon: ICONS.skills!, group: 'project' as const, read: { kind: 'skills' as const, project: p } }] : []),
    ...(agent.value.manage.includes('mcp') ? [{ key: 'p.mcp', label: t('manage.mcp'), icon: ICONS.mcp!, group: 'project' as const, read: { kind: 'mcp' as const, project: p } }] : []),
  ];
});
const listsMachines = computed(() => agent.value.features.includes('machines') && agent.value.member !== null);
const agentPlaces = computed<Place[]>(() => agent.value.manage.map((s: AgentSection): Place => {
  const base = { key: 'a.' + s, label: t('manage.' + s), icon: ICONS[s] ?? 'i-lucide-box', group: 'agent' as const };
  if (s === 'settings') {
    return { ...base, read: 'settings' };
  }
  if (s === 'skills' || s === 'mcp') {
    return { ...base, read: { kind: s, project: null } };
  }
  // the machines are a list of their own above the devices of the app
  return { ...base, read: { kind: 'agent', section: s, ...(s === 'machines' && listsMachines.value ? { devices: true } : {}) } };
}));
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository) — the daemons of the member's contexts;
//       those of a project are on its page
const daemonsPlace = computed<Place[]>(() => (agent.value.features.includes('daemons') && agent.value.member !== null
  ? [{ key: 'a.daemons', label: t('daemons.title'), icon: 'i-lucide-cog', group: 'agent', read: 'daemons' }]
  : []));
const subagentsPlace = computed<Place[]>(() => (agent.value.features.includes('subagents') && agent.value.member !== null
  ? [{ key: 'a.subagents', label: t('subagents.title'), icon: 'i-lucide-git-fork', group: 'agent', read: 'subagents' }]
  : []));
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository) — the machines of the member's contexts
const machinesPlace = computed<Place[]>(() => (listsMachines.value && !agent.value.manage.includes('machines')
  ? [{ key: 'a.machines', label: t('machines.title'), icon: 'i-lucide-monitor', group: 'agent', read: 'machines' }]
  : []));
const machinesContext = ref('');
const subagentsContext = ref('');
watch(() => agent.value.member?.id, (id) => {
  if (subagentsContext.value === '' && id !== undefined) {
    subagentsContext.value = 'member:' + String(id);
  }
  if (machinesContext.value === '' && id !== undefined) {
    // the owner of the agent begins with every machine, a member with their own
    machinesContext.value = agent.value.rights.agentOwner ? 'global' : 'member:' + String(id);
  }
}, { immediate: true });
const daemonsContext = ref('');
watch(() => agent.value.member?.id, (id) => {
  if (daemonsContext.value === '' && id !== undefined) {
    daemonsContext.value = 'member:' + String(id);
  }
}, { immediate: true });
// spec: brief/client-app.md#горячие-клавиши (main repository) — what is of this device, not of the agent
const devicePlaces = computed<Place[]>(() => [{ key: 'd.hotkeys', label: t('hotkeys.title'), icon: 'i-lucide-keyboard', group: 'device', read: 'hotkeys' }]);
const GROUP_NAMES = { project: 'manage.group.projectNav', agent: 'manage.group.agentNav', device: 'manage.group.deviceNav' } as const;
const all = computed(() => [...places.value, ...agentPlaces.value, ...daemonsPlace.value, ...subagentsPlace.value, ...machinesPlace.value, ...devicePlaces.value]);
const chosen = ref<string | null>(storage.get(SECTION_KEY));
watch(chosen, (key) => {
  if (key !== null) {
    storage.set(SECTION_KEY, key);
  }
});
const place = computed(() => all.value.find(p => p.key === chosen.value) ?? all.value[0] ?? null);
/** the section of the machines: their list stands above the devices of the app */
const withMachines = computed(() => typeof place.value?.read === 'object' && place.value.read.kind === 'agent' && place.value.read.devices === true);
const sectionItems = computed(() => all.value.map(p => ({ id: p.key, label: p.label, icon: p.icon, detail: t(GROUP_NAMES[p.group]) })));
/** what the search of a section starts with: what was found by the search of the management */
const focus = ref('');

// --- the search of the management (a key of the device opens it)
const searching = ref(false);
const settingNames = ref<string[]>([]);
async function openSearch(): Promise<void> {
  searching.value = true;
  if (settingNames.value.length === 0 && agent.value.manage.includes('settings')) {
    const got = await props.session.settings();
    settingNames.value = 'error' in got ? [] : got.map(x => x.key);
  }
}
const searchSections = computed<PickSection[]>(() => [
  { title: t('manage.group.projectNav'), items: [...places.value.map(p => ({ id: p.key, label: p.label, icon: p.icon })), ...projectItems.value.map(p => ({ ...p, id: 'project:' + p.id, detail: t('manage.chooseProject') }))] },
  { title: t('manage.group.agentNav'), items: agentPlaces.value.map(p => ({ id: p.key, label: p.label, icon: p.icon })) },
  { title: t('manage.group.deviceNav'), items: devicePlaces.value.map(p => ({ id: p.key, label: p.label, icon: p.icon })) },
  { title: t('manage.settings'), items: settingNames.value.map(k => ({ id: 'setting:' + k, label: k, icon: 'i-lucide-sliders-horizontal' })) },
]);
function found(id: string): void {
  searching.value = false;
  if (id.startsWith('project:')) {
    chooseProject(id.slice('project:'.length));
    chosen.value = 'p.project';
  } else if (id.startsWith('setting:')) {
    focus.value = id.slice('setting:'.length);
    chosen.value = 'a.settings';
  } else {
    focus.value = '';
    chosen.value = id;
  }
}
const hotkeys = useHotkeys();
function keys(e: KeyboardEvent): void {
  if (!e.defaultPrevented && hotkeys.match(e, 'manage') === 'manage.search') {
    e.preventDefault();
    void openSearch();
  }
}
onMounted(() => window.addEventListener('keydown', keys));
onUnmounted(() => window.removeEventListener('keydown', keys));

/** the settings of the project as data, when the server gives them so: a form instead of blocks */
const page = shallowRef<ProjectPage | null>(null);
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
  if (typeof p.read === 'object' && p.read.kind === 'project') {
    const read = await props.session.projectPage(p.read.project);
    if (n !== reads) {
      return;
    }
    loading.value = false;
    view.value = null;
    page.value = 'error' in read ? null : read;
    error.value = 'error' in read ? read.error : '';
    return;
  }
  page.value = null;
  if (p.read === 'daemons' || p.read === 'subagents' || p.read === 'machines' || p.read === 'hotkeys') {
    loading.value = false;
    view.value = null;
    return;
  }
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

// spec: brief/client-app.md#просмотр-скилла (main repository) — a skill stands at the side of the list, not over it
const viewer = createViewer();
useRunLinks({ session: () => props.session, viewer });
const wide = useMedia('(min-width: 1280px)');
const narrow = useMedia('(max-width: 767px)');
function openSkill(name: string): void {
  const read = place.value?.read;
  viewer.open({ kind: 'skill', chat: '', project: typeof read === 'object' && read.kind === 'skills' ? read.project : null, name });
}
// spec: brief/skills-mcp.md#включение-и-выключение-скилла (main repository)
const refused = ref<string | null>(null);
async function turnSkill(name: string, on: boolean): Promise<void> {
  const read = place.value?.read;
  refused.value = await props.session.turnSkill(typeof read === 'object' && read.kind === 'skills' ? read.project : null, name, on);
  await load();
}
watch(() => `${place.value?.key ?? ''}|${projectId.value ?? ''}`, () => {
  refused.value = null;
  viewer.close();
});

// a string: a new state of the agent with the same section and project reads nothing again
watch(() => `${place.value?.key ?? ''}|${projectId.value ?? ''}|${currentLang()}`, () => void load());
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
  <div class="relative flex min-h-0 min-w-0 flex-1 flex-col sm:flex-row" data-manage-screen>
    <nav class="flex shrink-0 flex-col gap-2 border-b border-default p-2 sm:w-60 sm:overflow-y-auto sm:border-e sm:border-b-0" :aria-label="t('manage.title')">
      <button
        type="button" class="flex items-center gap-2 rounded border border-default px-2 py-1 text-start text-sm text-dimmed hover:bg-elevated"
        :title="t('manage.searchHint')" data-manage-search-open @click="openSearch"
      >
        <UIcon name="i-lucide-search" class="shrink-0" />
        <span class="min-w-0 flex-1 truncate">{{ t('manage.search') }}</span>
        <kbd v-if="hotkeys.label('manage.search') !== ''" class="hidden rounded border border-default px-1 text-xs sm:inline">{{ hotkeys.label('manage.search') }}</kbd>
      </button>
      <!-- a narrow screen: the project and the section as two choices in one line -->
      <div class="flex gap-2 sm:hidden">
        <PickButton
          class="min-w-0 flex-1" name="manage-project" :items="projectItems" :value="projectId === null ? '' : String(projectId)" :auto="t('manage.noProject')"
          :placeholder="t('manage.chooseProject')" @choose="chooseProject"
        />
        <PickButton class="min-w-0 flex-1" name="manage-section" :items="sectionItems" :value="place?.key ?? ''" :placeholder="t('manage.title')" @choose="chosen = $event; focus = ''" />
      </div>
      <section class="hidden flex-col gap-0.5 sm:flex" :aria-label="t('manage.group.projectNav')" data-manage-group="project">
        <p class="px-2 pt-1 text-xs text-dimmed uppercase">{{ t('manage.group.projectNav') }}</p>
        <PickButton
          name="manage-project-wide" :items="projectItems" :value="projectId === null ? '' : String(projectId)" :auto="t('manage.noProject')"
          :placeholder="t('manage.chooseProject')" @choose="chooseProject"
        />
        <button
          v-for="p in places" :key="p.key" type="button" class="flex items-center gap-2 rounded px-2 py-1 text-start text-sm"
          :class="place?.key === p.key ? 'bg-elevated font-medium' : 'text-muted hover:bg-elevated'" :data-manage-place="p.key" @click="chosen = p.key; focus = ''"
        >
          <UIcon :name="p.icon" class="shrink-0" /><span class="truncate">{{ p.label }}</span>
        </button>
      </section>
      <section v-if="agentPlaces.length > 0" class="hidden flex-col gap-0.5 sm:flex" :aria-label="t('manage.group.agentNav')" data-manage-group="agent">
        <p class="px-2 pt-2 text-xs text-dimmed uppercase">{{ t('manage.group.agentNav') }}</p>
        <button
          v-for="p in agentPlaces" :key="p.key" type="button" class="flex items-center gap-2 rounded px-2 py-1 text-start text-sm"
          :class="place?.key === p.key ? 'bg-elevated font-medium' : 'text-muted hover:bg-elevated'" :data-manage-place="p.key" @click="chosen = p.key; focus = ''"
        >
          <UIcon :name="p.icon" class="shrink-0" /><span class="truncate">{{ p.label }}</span>
        </button>
      </section>
      <section class="hidden flex-col gap-0.5 sm:flex" :aria-label="t('manage.group.deviceNav')" data-manage-group="device">
        <p class="px-2 pt-2 text-xs text-dimmed uppercase">{{ t('manage.group.deviceNav') }}</p>
        <button
          v-for="p in devicePlaces" :key="p.key" type="button" class="flex items-center gap-2 rounded px-2 py-1 text-start text-sm"
          :class="place?.key === p.key ? 'bg-elevated font-medium' : 'text-muted hover:bg-elevated'" :data-manage-place="p.key" @click="chosen = p.key; focus = ''"
        >
          <UIcon :name="p.icon" class="shrink-0" /><span class="truncate">{{ p.label }}</span>
        </button>
      </section>
    </nav>
    <UModal v-model:open="searching" :title="t('manage.search')" :description="t('manage.searchHint')" :ui="{ content: 'max-w-md', body: 'p-0 sm:p-0' }">
      <template #body>
        <PickList name="manage-found" class="w-full! max-w-none!" :sections="searchSections" :placeholder="t('manage.searchHint')" @pick="found" />
      </template>
    </UModal>

    <main ref="pane" class="min-h-0 min-w-0 flex-1 overflow-y-auto p-4">
      <template v-if="place?.read === 'hotkeys'">
        <h2 class="mb-3 truncate text-base font-semibold text-highlighted">{{ place.label }}</h2>
        <HotkeysSection />
      </template>
      <p v-else-if="!offered" class="text-sm text-muted" data-manage-old>{{ t('manage.old') }}</p>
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
                <UButton v-for="(b, j) in line" :key="j" size="xs" color="secondary" variant="outline" :disabled="agent.connection !== 'online'" data-manage-card-button @click="agent.member !== null && session.press(personalChat(agent.member.id), answer.id, b.data)">{{ b.text }}</UButton>
              </template>
            </div>
          </template>
        </div>
        <p v-if="refused !== null" class="mb-3 rounded bg-error/10 px-3 py-2 text-sm text-error" role="alert" data-manage-refused>{{ refused }}</p>
        <p v-if="error !== ''" class="rounded bg-error/10 px-3 py-2 text-sm text-error" role="alert" data-manage-error>{{ error }}</p>
        <ProjectSettings
          v-else-if="page !== null && typeof place.read === 'object' && place.read.kind === 'project'" :session="session" :page="page"
          :disabled="agent.connection !== 'online' || waiting" @changed="load" @run="run"
        />
        <MachinesList v-else-if="place.read === 'machines'" :session="session" :context="machinesContext" switchable @context="machinesContext = $event" />
        <SubagentsList v-else-if="place.read === 'subagents'" :session="session" :context="subagentsContext" switchable opens @context="subagentsContext = $event" @run="viewer.open(partTarget('', $event))" />
        <DaemonsList v-else-if="place.read === 'daemons'" :session="session" :context="daemonsContext" switchable @context="daemonsContext = $event" />
        <ModelsBoard v-else-if="board !== null && boarded(place)" :board="board" :disabled="agent.connection !== 'online' || waiting" :catalog="session.modelCatalog" @run="run" />
        <template v-else-if="withMachines">
          <MachinesList :session="session" :context="machinesContext" switchable class="mb-6" @context="machinesContext = $event" />
          <ManageSection v-if="view !== null" :key="place.key + focus" :view="view" :query="focus" :disabled="agent.connection !== 'online' || waiting" :catalog="session.modelCatalog" @run="run" />
        </template>
        <p v-else-if="view === null" class="text-sm text-muted">{{ t('manage.loading') }}</p>
        <ManageSection
          v-else :key="place.key + focus" :view="view" :query="focus" :disabled="agent.connection !== 'online' || waiting" :catalog="session.modelCatalog"
          :opens-skills="agent.features.includes('manage.skill')" :turns-skills="agent.features.includes('manage.skill.turn')" @run="run" @skill="openSkill" @turn="turnSkill"
        />
      </template>
      <p v-else class="text-sm text-muted">{{ t('manage.empty') }}</p>
    </main>
    <ViewerPanel :viewer="viewer" :session="session" :mode="wide ? 'side' : narrow ? 'full' : 'over'" :open-link="openLink" />
  </div>
</template>
