<script setup lang="ts">
import USlideover from '@nuxt/ui/components/Slideover.vue';
import { computed, nextTick, ref, watch } from 'vue';
import { createDrafts, type Drafts } from '../app/drafts.js';
import { useBack } from '../app/guards.js';
import type { Images } from '../app/images.js';
import { createPlace, type PlaceStore, type Shown } from '../app/place.js';
import type { Session } from '../app/session.js';
import { useMedia } from '../app/media.js';
import { useRunLinks } from '../app/run-links.js';
import { useStartRun } from '../app/start-run.js';
import { createViewer, type StartRun, type StartTab } from '../app/viewer.js';
import type { AppWindow } from '../app/windows.js';
import { t } from '../i18n.js';
import { isOwnPane } from '../panes/panes.js';
import type { FileRef } from '../protocol/index.js';
import { chatWord, own, personalChat } from '../state/index.js';
import ChatMembers from './ChatMembers.vue';
import ChatPane from './ChatPane.vue';
import ChatSidebar from './ChatSidebar.vue';
import ChatTabs from './ChatTabs.vue';
import ViewerPanel from '../viewer/ViewerPanel.vue';
import ProjectPage from './ProjectPage.vue';
import './words.js';

// The chat view: the sidebar of projects and chats on the left, the open chat or the page of a project on the right.
// On a narrow screen the sidebar slides over from the left. The carrier gives the session, the pictures, the way out
// for links and, if it can, the way to save a file.
// spec: brief/client-app.md#вид-чат (main repository) — вид «чат»
const props = defineProps<{
  session: Session;
  images: Images;
  openLink: (url: string) => void;
  download: ((chat: string, file: FileRef) => void) | null;
  drafts?: Drafts;
  /** where the place shown is kept for both views; without it — on the device */
  place?: PlaceStore;
  /** a chat to open once it is in the list (a link that opened the app named it); `started` says it was used */
  start?: string | null;
  /** a run a link named: it opens in the panel */
  startRun?: StartRun | StartTab | null;
  /** the window of the app this view is in: its tabs of chats (spec: brief/client-app.md#окна-приложения) */
  win?: AppWindow | undefined;
}>();
const emit = defineEmits<{ started: []; startedRun: [] }>();


const agent = computed(() => props.session.agent.value);
const personal = computed(() => (agent.value.member === null ? null : personalChat(agent.value.member.id)));
const drafts = props.drafts ?? createDrafts();
// the chat view opens where it (or the console view) was left: the place is one for both and kept on the device
// spec: brief/client-app.md#вид-чат-и-вид-консоль (main repository) — одно место на оба вида
const place = props.place ?? props.win?.place ?? createPlace();
const tabbed = computed(() => props.win?.enabled.value === true);
/** The chat for what the window names as open: a panel of the console is no chat, the first chat beside it is. */
const chatFor = (open: string | null): string | null =>
  (open === null || !isOwnPane(open) ? open : props.win?.self.value.chats.find(c => !isOwnPane(c)) ?? null);
const keptActive = chatFor(props.win?.self.value.active ?? null);
const keptPlace = place.get().shown;
const kept: Shown = keptActive !== null && tabbed.value ? { kind: 'chat', id: keptActive }
  : keptPlace?.kind === 'chat' && isOwnPane(keptPlace.id) ? null : keptPlace;
const keptGone = kept?.kind === 'chat' && agent.value.connection === 'online' && Object.keys(agent.value.chats).length > 0
  && kept.id !== personal.value && !Object.hasOwn(agent.value.chats, kept.id);
const picked = ref<Shown>(keptGone ? null : kept);
/** Tells the place picked here, with its project, so the console view opens there. */
function pick(next: Shown): void {
  picked.value = next;
  const project = next === null ? null : next.kind === 'project' ? next.id : own(agent.value.chats, next.id)?.project ?? null;
  place.set({ shown: next, project });
}
const narrowOpen = ref(false);
const membersOf = ref<string | null>(null);

const shown = computed<Shown>(() => picked.value ?? (personal.value === null ? null : { kind: 'chat', id: personal.value }));
const activeChat = computed(() => (shown.value?.kind === 'chat' ? shown.value.id : null));
const activeProject = computed(() => (shown.value?.kind === 'project' ? shown.value.id : null));
const membersItem = computed(() => (membersOf.value === null ? null : own(agent.value.chats, membersOf.value) ?? null));

// the panel beside the chat: what it shows goes when another chat is opened
const viewer = createViewer();
const wide = useMedia('(min-width: 1280px)');
watch(activeChat, (chat) => {
  viewer.keep(chat);
  // the files beside a chat are those of its project: another chat — other files
  const files = viewer.target.value;
  const context = chat === null ? null : contextOfChat(chat);
  if (files?.kind === 'explorer' && context !== null && context !== files.context) {
    viewer.open({ kind: 'explorer', chat: '', context });
  }
});
/** whose files stand beside a chat: its project's, else the member's own */
function contextOfChat(chat: string): string | null {
  const project = own(agent.value.chats, chat)?.project ?? null;
  return project !== null ? 'project:' + String(project) : agent.value.member === null ? null : 'member:' + String(agent.value.member.id);
}
const openFiles = (context: string, wanted?: { pane: string; stay: boolean }): void => viewer.open({ kind: 'explorer', chat: '', context, wanted });
useStartRun({ session: () => props.session, viewer, start: () => props.startRun ?? null, started: () => emit('startedRun') });
useRunLinks({ session: () => props.session, viewer });

function openChat(id: string): void {
  narrowOpen.value = false;
  const win = props.win;
  if (win === undefined || !tabbed.value || win.self.value.chats.includes(id)) {
    win?.update({ active: id });
    pick({ kind: 'chat', id });
    return;
  }
  // a chat opened here is a tab of this window, also when another window shows it (decision of the owner of the agent);
  // a tab dragged or moved to another window still moves
  win.update({ chats: [...win.self.value.chats, id], active: id });
  pick({ kind: 'chat', id });
}

/** Closes a tab: the one before it opens; the last tab of a window that is not the first closes the window. */
function closeTab(chat: string): void {
  const win = props.win;
  if (win === undefined) {
    return;
  }
  const rest = win.self.value.chats.filter(c => c !== chat);
  if (rest.length === 0) {
    win.release(chat);
    pick(null);
    return;
  }
  const at = win.self.value.chats.indexOf(chat);
  win.update({ chats: rest, active: win.self.value.active === chat ? rest[Math.max(0, at - 1)] ?? null : win.self.value.active });
}

// the open tab of the window is the chat shown: it changes when a tab is taken from or given to another window
watch(() => props.win?.self.value.active ?? null, (open) => {
  if (!tabbed.value) {
    return;
  }
  const active = chatFor(open);
  if (active !== null && activeChat.value !== active) {
    pick({ kind: 'chat', id: active });
  } else if (active === null && picked.value?.kind === 'chat' && !(props.win?.self.value.chats ?? []).includes(picked.value.id)) {
    pick(null);
  }
});

// a tab of another window let go over this one: it moves here
const ownDrag = ref(false);
const dropZone = ref(false);
function onDragOver(e: DragEvent): void {
  if (props.win === undefined || ownDrag.value || !props.win.carriesTab(e.dataTransfer)) {
    return;
  }
  e.preventDefault();
  if (e.dataTransfer !== null) {
    e.dataTransfer.dropEffect = 'move';
  }
  dropZone.value = true;
}
function onDrop(e: DragEvent): void {
  dropZone.value = false;
  const got = props.win?.dropped(e.dataTransfer) ?? null;
  // a panel or a file is a pane of the consoles: a view of chats has no place for it
  if (got === null || isOwnPane(got.chat)) {
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  props.win!.took(got.chat, got.from);
  pick({ kind: 'chat', id: got.chat });
}
const titleOfChat = (chat: string): string => {
  const name = chatWord(agent.value, chat);
  return chat === personal.value ? t('privateChat') : 'title' in name ? name.title : t(name.word);
};

/** The chat a run went in; on a narrow window the panel over it goes. */
function openFromRun(id: string): void {
  openChat(id);
  if (!wide.value) {
    viewer.close();
  }
}

const pane = ref<InstanceType<typeof ChatPane> | null>(null);
/** Files dropped on a chat of the list: it opens and they wait in its input. */
async function openWith(id: string, files: File[]): Promise<void> {
  openChat(id);
  await nextTick();
  pane.value?.take(files);
}

function openProject(id: number): void {
  pick({ kind: 'project', id });
  narrowOpen.value = false;
}

// a step back: from a chat or a project to the private chat, and first of all the slid-over list closes
useBack(() => picked.value !== null && !(picked.value.kind === 'chat' && picked.value.id === personal.value), () => {
  pick(null);
});
useBack(() => narrowOpen.value, () => {
  narrowOpen.value = false;
});

// the chat a link or a notification named opens when the list has it; the carrier forgets it (`started`), so the same
// chat can be named again later
let handled: string | null = null;
watch([() => agent.value.chats, personal, () => props.start ?? null] as const, ([chats, mine, start]) => {
  if (start === null) {
    handled = null;
    return;
  }
  if (start === handled) {
    return;
  }
  if (start === mine || Object.hasOwn(chats, start)) {
    handled = start;
    // the carrier forgets it: the view made again (after the console or the management) does not jump back to it
    emit('started');
    if (start === mine) {
      pick(null);
      narrowOpen.value = false;
    } else {
      openChat(start);
    }
  }
}, { immediate: true });

// a chat that left the list (deleted, left, access taken away) gives way to the private chat
watch(() => agent.value.chats, (chats) => {
  const s = picked.value;
  if (s?.kind === 'chat' && s.id !== personal.value && !Object.hasOwn(chats, s.id) && agent.value.connection === 'online') {
    pick(null);
  }
});

// a project deleted here or elsewhere gives way to the private chat; a list not read yet takes nothing away
watch(() => agent.value.projects, (now, before) => {
  const s = picked.value;
  if (s?.kind === 'project' && Object.hasOwn(before, String(s.id)) && !Object.hasOwn(now, String(s.id))) {
    pick(null);
  }
});
// spec: brief/client-app.md#отметки-проектов (main repository) — nothing new is marked in the project on screen
watch(() => activeProject.value ?? (activeChat.value === null ? null : own(agent.value.chats, activeChat.value)?.project ?? null), project => props.session.showProject(project), { immediate: true });

watch(() => agent.value.connection === 'online', (online) => {
  if (online) {
    void props.session.refreshProjects();
  }
}, { immediate: true });
</script>

<template>
  <div class="flex min-h-0 min-w-0 flex-1" data-chat-screen @dragstart="ownDrag = true" @dragend="ownDrag = false">
    <aside class="hidden w-72 shrink-0 border-e border-default lg:block">
      <ChatSidebar :session="session" :active="activeChat" :active-project="activeProject" :win="win" @open="openChat" @files="openWith" @project="openProject" @members="membersOf = $event" />
    </aside>
    <USlideover v-model:open="narrowOpen" side="left" :title="t('chats')" class="lg:hidden" :ui="{ body: 'p-0 sm:p-0' }">
      <template #body>
        <ChatSidebar :session="session" :active="activeChat" :active-project="activeProject" :win="win" @open="openChat" @project="openProject" @members="membersOf = $event" />
      </template>
    </USlideover>
    <div class="relative flex min-h-0 min-w-0 flex-1 flex-col" @dragover.capture="onDragOver" @dragleave.self="dropZone = false" @drop.capture="onDrop">
      <ChatTabs v-if="win !== undefined && tabbed" :session="session" :win="win" :title-of="titleOfChat" @open="openChat" @close="closeTab" />
      <div v-if="dropZone" class="pointer-events-none absolute inset-1 z-30 flex items-center justify-center rounded border-2 border-dashed border-primary bg-default/80 text-sm" data-window-drop>{{ t('window.dropHere') }}</div>
      <ChatPane
        v-if="shown?.kind === 'chat'"
        ref="pane"
        :session="session"
        :chat="shown.id"
        :images="images"
        :viewer="viewer"
        :drafts="drafts"
        :open-link="openLink"
        :download="download"
        @sidebar="narrowOpen = true"
        @project="openProject"
        @members="membersOf = $event"
        @files="openFiles($event)"
        @gone="picked = null"
      />
      <ProjectPage v-else-if="shown?.kind === 'project'" :session="session" :project="shown.id" @open="openChat" @sidebar="narrowOpen = true" @members="membersOf = $event" @file="(pane, stay) => openFiles('project:' + shown!.id, { pane, stay })" />
      <p v-else class="flex flex-1 items-center justify-center text-sm text-muted">{{ t('state.' + agent.connection) }}</p>
    </div>
    <ViewerPanel :viewer="viewer" :session="session" :images="images" :download="download" :mode="wide ? 'side' : 'full'" opens-chats :here="activeChat" @open="openFromRun" />
    <ChatMembers v-if="membersItem !== null && membersItem.kind === 'shared'" :open="true" :session="session" :chat="membersItem" @close="membersOf = null" />
  </div>
</template>
