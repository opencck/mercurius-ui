<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UDropdownMenu from '@nuxt/ui/components/DropdownMenu.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import UInput from '@nuxt/ui/components/Input.vue';
import UModal from '@nuxt/ui/components/Modal.vue';
import { DockviewVue, type DockviewTheme, type DockviewApi, type DockviewReadyEvent, type IDockviewPanel } from 'dockview-vue';
import 'dockview-vue/dist/styles/dockview.css';
import { computed, onBeforeUnmount, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { DEED_ICONS, deedsOf, mayManage, mayPress, type Deed, chatSettings } from '../app/chat-deeds.js';
import type { MenuSections } from '../app/context-menu.js';
import { createDrafts, type Drafts } from '../app/drafts.js';
import { createInputHistory, type InputHistory } from '../app/history.js';
import type { Images } from '../app/images.js';
import { createPlace, type PlaceStore } from '../app/place.js';
import type { Session } from '../app/session.js';
import { MARK_ICONS, chatsOfProject, markOf, type ChatMark } from '../app/sidebar.js';
import ChatAsk from '../chat/ChatAsk.vue';
import ChatMembers from '../chat/ChatMembers.vue';
import { matchesParts } from '../chat/model-filter.js';
import { t } from '../i18n.js';
import type { FileRef } from '../protocol/index.js';
import { layoutKey, own, personalChat } from '../state/index.js';
import { useBack } from '../app/guards.js';
import { copyText } from '../app/copy.js';
import CloseAsk from '../files/CloseAsk.vue';
import { overTree } from '../files/row-drag.js';
import { editsOf, unsavedOf } from '../files/edits.js';
import { titleOfFile } from '../files/names.js';
import InlineTitle from '../components/InlineTitle.vue';
import ChatMenu from './ChatMenu.vue';
import { useRunLinks } from '../app/run-links.js';
import { useStartRun } from '../app/start-run.js';
import { createViewer, partTarget, type StartRun } from '../app/viewer.js';
import { windowItems } from '../app/windows-menu.js';
import type { AppWindow } from '../app/windows.js';
import ViewerPanel from '../viewer/ViewerPanel.vue';
import ConsolePane from './ConsolePane.vue';
import '../browser/words.js';
import '../subagents/words.js';
import '../machines/words.js';
import '../daemons/words.js';
import PanelMenu from '../panes/PanelMenu.vue';
import PanelView from '../panes/PanelView.vue';
import { PANEL_TITLE, filePaneOf, isOwnPane, movedPane, paneKindOf, paneOf, type PaneKind } from '../panes/panes.js';
import ConsoleTab from './ConsoleTab.vue';
import ProjectMenu from './ProjectMenu.vue';
import { CONSOLE_COMPONENT, fromDockview, keepActive, paneId, preset, readEnvelope, sameTiling, takes, toDockview, withPane, withZooms, withoutChats, zoomStep, type Envelope, type Preset } from './layout.js';
import { followGroups, relayout } from './tiling';
import { lastWrites } from './writes.js';
import './words.js';

// The console view: the chats of one project as consoles tiled with dockview — split, resized, dragged, grouped in
// tabs, one filling the window. The layout lives on the server per member and project: read on opening, written a
// second after the last change, taken again when another device of the member changed it. Below `sm` there is no
// tiling: the consoles of the project are tabs, one on screen, and the layout on the server stays as it is. Keys:
// Ctrl+Alt+arrows — the next pane, Ctrl+Alt+\ and Ctrl+Alt+- — a new console right or below, Ctrl+Alt+W — close the
// pane, Ctrl+K — the palette.
// spec: brief/client-app.md#раскладка-панелей (main repository)
// spec: brief/client-app.md#вид-консоль (main repository) — вид «консоль»
// ref: references/hermes-agent/apps/desktop/src/components/pane-shell/tree/store.ts@e96221fa:L58-L79 — раскладка читается, проверяется, иначе раскладка по умолчанию; отступление: хранится на сервере, а не на устройстве
const props = defineProps<{
  session: Session;
  images: Images;
  openLink: (url: string) => void;
  /** saves a file of a chat; without it files are named only */
  download?: ((chat: string, file: FileRef) => void) | null;
  drafts?: Drafts;
  history?: InputHistory;
  /** where the place shown is kept for both views; without it — on the device */
  place?: PlaceStore;
  /** a run a link named: it opens in the panel */
  startRun?: StartRun | null;
  /** the window of the app this view is in: its own layout, consoles moved between windows */
  win?: AppWindow | undefined;
}>();
const emit = defineEmits<{ startedRun: [] }>();
// spec: brief/client-app.md#окна-приложения (main repository) — a layout of each window, consoles moved between them
const winId = props.win?.id ?? 'main';
const tiled = computed(() => props.win?.enabled.value === true);

/** a change of the layout is written this long after the last one */
const SAVE_AFTER = 1000;
const NARROW = '(max-width: 639px)';

const agent = computed(() => props.session.agent.value);
const drafts = props.drafts ?? createDrafts();
const history = props.history ?? createInputHistory();
// the console view opens on the project the chat view (or itself) was left in, and tells the project and the console
// on screen back: the place is one for both views and kept on the device
// spec: brief/client-app.md#вид-чат-и-вид-консоль (main repository) — одно место на оба вида
const place = props.place ?? props.win?.place ?? createPlace();
const projectId = ref<number | null>(place.get().project ?? props.win?.self.value.project ?? null);
// the project is chosen in the first window; another one belongs to the project of its record, which it may read after
// it opened (spec: brief/client-app.md#окна-приложения)
const bound = computed(() => props.win?.main === false);
watch(() => (bound.value ? props.win?.self.value.project ?? null : undefined), (of) => {
  if (of !== undefined) {
    projectId.value = of;
  }
}, { immediate: true, flush: 'sync' });
// spec: brief/client-app.md#отметки-проектов (main repository) — nothing new is marked in the project on screen
watch(projectId, project => props.session.showProject(project), { immediate: true });
// a project deleted elsewhere gives way to the chats without one; a list not read yet takes nothing away
watch(() => (projectId.value === null ? null : Object.hasOwn(agent.value.projects, String(projectId.value)) ? projectId.value : -1), (now, before) => {
  if (now === -1 && before === projectId.value && !bound.value) {
    projectId.value = null;
  }
});
// the window learns the project shown at once: the unread on the icon of the app is of it
place.set({ shown: place.get().shown, project: projectId.value });
/** the chat of the active pane of the tiling */
const activeWide = ref<string | null>(null);
const api = shallowRef<DockviewApi | null>(null);
const env = ref<Envelope | null>(null);
const dropped = ref(false);
const narrow = ref(typeof window !== 'undefined' && window.matchMedia(NARROW).matches);
const tab = ref<string | null>(null);
// one panel over the consoles: what is opened from any of them
const viewer = createViewer();
const openSkill = (project: number | null, name: string): void => viewer.open({ kind: 'skill', chat: '', project, name });
const openPart = (part: { run: number; goal: string }): void => viewer.open(partTarget('', part));
useStartRun({ session: () => props.session, viewer, start: () => props.startRun ?? null, started: () => emit('startedRun') });
useRunLinks({ session: () => props.session, viewer });
const paletteOpen = ref(false);
const query = ref('');
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let writtenVersion = -1;
/** writes of the layout on their way to the server */
let writing = 0;
/** the layout as last read or written, so applying it (dockview tells of the change a moment later) writes nothing */
let lastJson = '';
/** saving waits for a layout read from the server: a failed read must not replace the layout kept there */
let ready = false;
/** the layout another device wrote is being read */
let rereading = false;
/** until then what dockview changes in the sizes of a layout just applied is its own measuring, not a change of the person */
let settling = 0;
const SETTLE = 600;
/** a read of the layout is on its way: what is opened meanwhile waits for it, or applying the read would drop it */
let reading = false;
/** a read or a write the server did not take is tried again, each time later, and not without end */
const TRY_AGAIN = 2000;
const TRIES = 5;
let readTimer: ReturnType<typeof setTimeout> | null = null;
let writeTimer: ReturnType<typeof setTimeout> | null = null;
let readTries = 0;
let writeTries = 0;
/** the view is left: nothing is read or tried again */
let left = false;
let queued: { chat: string; direction: 'right' | 'below' | 'within' }[] = [];

// the list of projects is read here too: a device that opens on this view has not been through the chat view
watch(() => agent.value.connection === 'online', (online) => {
  if (online) {
    void props.session.refreshProjects();
  }
}, { immediate: true });
const projectChats = computed(() => chatsOfProject(agent.value, projectId.value));
// The private chat with the agent is the main one — notices and the agent's own messages come there — and it is not a
// chat of the list: the menu of chats opens its console in any project, so a card there is answered without leaving it.
// spec: brief/client-app.md#вид-консоль (main repository) — меню чатов
const personal = computed(() => (agent.value.member === null ? null : personalChat(agent.value.member.id)));
/** what a console shows beside its title: nothing for a chat of the app, the mark of what the chat is bound to otherwise */
const markOn = (chat: string): ChatMark | null => {
  if (chat === personal.value) {
    return 'personal';
  }
  const item = own(agent.value.chats, chat);
  const mark = item === undefined ? null : markOf(item);
  return mark === 'private' ? null : mark;
};
/** the chats a console of this project may show: the private chat and its own chats */
const chats = computed(() => {
  const list = projectChats.value.map(c => c.id);
  return personal.value !== null ? [personal.value, ...list] : list;
});
/** the chats a layout starts with: a project with its own ones, the private chat comes there when it is asked for */
const starting = computed(() => (projectId.value === null ? chats.value : projectChats.value.map(c => c.id)));
const titleOf = (chat: string): string => {
  const kind = paneKindOf(chat);
  if (kind !== null) {
    return t(PANEL_TITLE[kind]);
  }
  const file = filePaneOf(chat);
  if (file !== null) {
    return titleOfFile(file);
  }
  const personal = agent.value.member !== null && chat === personalChat(agent.value.member.id);
  return personal ? t('privateChat') : own(agent.value.chats, chat)?.title ?? chat;
};
const paneProps = (chat: string) => {
  const item = own(agent.value.chats, chat) ?? null;
  const personal = agent.value.member !== null && chat === personalChat(agent.value.member.id);
  return {
    group: item?.kind === 'shared' || item?.kind === 'place',
    canWrite: personal || (item?.canWrite ?? false),
    buttons: mayPress(props.session, item, personal),
  };
};

/** A console of a chat of the app is renamed on its tab; the private chat and a place of a messenger are not. */
const canRename = (chat: string): boolean => {
  const item = own(agent.value.chats, chat);
  return item !== undefined && mayManage(item);
};

// a chat made shared, left or deleted from here: the question, then the deed; the pane of a deleted one goes with it
const deed = ref<{ chat: string; what: Deed } | null>(null);
const deedChat = computed(() => (deed.value === null ? null : own(agent.value.chats, deed.value.chat) ?? null));
/** the shared chat whose members are shown */
const membersOf = ref<string | null>(null);
const membersItem = computed(() => (membersOf.value === null ? null : own(agent.value.chats, membersOf.value) ?? null));
/**
 * What the menu of a console adds, as the menu of the chat in the chat view: pin, the members, answering only when
 * mentioned and the mirror of the project of a shared chat; share or leave, the archive, delete — as the member may.
 *
 * spec: brief/client-app.md#вид-консоль (main repository) — меню вкладки как меню чата
 */
function chatMenu(chat: string): MenuSections {
  const file = filePaneOf(chat);
  if (file !== null) {
    return [[
      ...(chat === previewFile.value ? [{ label: t('files.keep'), icon: 'i-lucide-pin', run: () => { previewFile.value = null; } }] : []),
      file.view === 'commit' || file.view === 'compare' ? { label: t('commits.copyHash'), icon: 'i-lucide-copy', run: () => void copyText(file.view === 'commit' ? file.hash : file.to) }
        : { label: t('files.copyPath'), icon: 'i-lucide-copy', run: () => void copyText(file.path) },
    ], windowItems(props.win, chat, titleOf)].filter(s => s.length > 0);
  }
  const item = own(agent.value.chats, chat);
  if (item === undefined || agent.value.connection !== 'online') {
    return [];
  }
  const row = (what: Deed) => ({ label: t('action.' + what), icon: DEED_ICONS[what], danger: what === 'delete', run: () => { deed.value = { chat, what }; } });
  const deeds = deedsOf(props.session, item);
  return [
    chatSettings(props.session, item, t, () => { membersOf.value = chat; }),
    windowItems(props.win, chat, titleOf),
    [
      ...deeds.filter(d => d !== 'delete').map(row),
      ...(mayManage(item) ? [{ label: t('action.archive'), icon: 'i-lucide-archive', run: () => void archive(chat) }] : []),
    ],
    deeds.filter(d => d === 'delete').map(row),
  ].filter(s => s.length > 0);
}
const renaming = ref<string | null>(null);
async function rename(chat: string, title: string): Promise<void> {
  renaming.value = null;
  await props.session.renameChat(chat, title);
}

// a chat renamed elsewhere (the chat view, another device): dockview keeps the title of a pane for its own lists
watch(() => agent.value.chats, () => {
  for (const panel of api.value?.panels ?? []) {
    const chat = (panel.params as { chat?: string } | undefined)?.chat;
    if (chat !== undefined && panel.title !== titleOf(chat)) {
      panel.api.setTitle(titleOf(chat));
    }
  }
});

// --- the size of each console: the member's own for the pane, kept with the layout

// spec: brief/client-app.md#раскладка-панелей (main repository) — масштаб панели
/** the zoom of the console of a chat, percent; none — 100 */
const zooms = ref<Record<string, number>>({});
const zoomOf = (chat: string): number => (Object.hasOwn(zooms.value, chat) ? zooms.value[chat]! : 100);

/** Sets the size of the console of a chat and keeps it with the layout, as any change of it. */
/** without it dockview puts its own colours on what lies inside */
const THEME: DockviewTheme = { name: 'mercurius', className: 'dockview-theme-dark m-dockview' };

function setZoom(chat: string, zoom: number): void {
  if (zoom === zoomOf(chat)) {
    return;
  }
  zooms.value = { ...zooms.value, [chat]: zoom };
  if (api.value !== null) {
    save();
  } else if (env.value !== null) {
    const next = withZooms(env.value, zooms.value);
    env.value = next;
    write(projectId.value, next);
  }
}
const zoomBy = (chat: string | null, dir: 1 | -1 | 0): void => {
  if (chat !== null) {
    setZoom(chat, dir === 0 ? 100 : zoomStep(zoomOf(chat), dir));
  }
};

// Ctrl and the wheel over a console sizes that console, not the page; one step at a time however fast the wheel turns
const screen = ref<HTMLElement | null>(null);
/** the least time between two steps of the wheel, ms */
const WHEEL_PACE = 60;
let wheeled = 0;
/** what the pane under an element shows: a console, a panel or a file */
function paneAt(el: Element): string | undefined {
  const at = el.closest<HTMLElement>('[data-console], [data-pane]')?.dataset;
  return at?.console ?? at?.pane;
}
function onWheel(e: WheelEvent): void {
  const chat = e.ctrlKey && e.target instanceof Element ? paneAt(e.target) : undefined;
  if (chat === undefined || e.deltaY === 0) {
    return;
  }
  e.preventDefault();
  if (e.timeStamp - wheeled >= WHEEL_PACE) {
    wheeled = e.timeStamp;
    zoomBy(chat, e.deltaY < 0 ? 1 : -1);
  }
}

// --- the layout: read, applied, written

/** What the tiling shows now, as the server would keep it. */
const current = (dock: DockviewApi): Envelope => withZooms(fromDockview(dock.toJSON()), zooms.value);

/** the chats that have a console now, for the menu of chats */
const openedWide = ref<ReadonlySet<string>>(new Set());
function readOpened(): void {
  openedWide.value = new Set((api.value?.panels ?? []).map(p => (p.params as { chat?: string } | undefined)?.chat).filter((c): c is string => c !== undefined));
}
const opened = computed<ReadonlySet<string>>(() => (narrow.value ? new Set((env.value?.panes ?? []).map(p => p.chat)) : openedWide.value));

const zoomsOf = (of: Envelope): Record<string, number> => Object.fromEntries(of.panes.filter(p => p.zoom !== undefined).map(p => [p.chat, p.zoom!]));

function apply(next: Envelope): void {
  env.value = next;
  zooms.value = zoomsOf(next);
  // the chat the chat view was left on is the console on screen, if the layout has it
  const kept = place.get().shown;
  const wanted = kept?.kind === 'chat' ? kept.id : null;
  tab.value = next.panes.find(p => p.chat === wanted)?.id ?? next.panes.find(p => p.id === tab.value)?.id ?? next.panes[0]?.id ?? null;
  const dock = api.value;
  if (dock === null) {
    lastJson = JSON.stringify(next);
    return;
  }
  try {
    dock.clear();
    if (next.panes.length > 0) {
      dock.fromJSON(toDockview(next, titleOf) as unknown as Parameters<DockviewApi['fromJSON']>[0]);
    }
  } catch {
    // a layout dockview refuses: nothing of it is shown, and nothing is written over it
    dock.clear();
  }
  readOpened();
  relayout(dock, () => api.value === dock);
  dock.panels.find(p => (p.params as { chat?: string } | undefined)?.chat === wanted)?.api.setActive();
  // as it came to stand here, its tab on screen included: that is what a change of the person is told from
  lastJson = JSON.stringify(current(dock));
  settling = Date.now() + SETTLE;
  activeWide.value = (dock.activePanel?.params as { chat?: string } | undefined)?.chat ?? null;
}

/** the chat of the console on screen: the tab of a narrow screen, the active pane of the tiling */
const activeChat = computed(() => (narrow.value ? env.value?.panes.find(p => p.id === tab.value)?.chat ?? null : activeWide.value));
/** Tells the place of this view: the console on screen, or the page of the project when it has none. */
function tell(): void {
  const chat = activeChat.value;
  place.set({ shown: chat !== null ? { kind: 'chat', id: chat } : projectId.value === null ? null : { kind: 'project', id: projectId.value }, project: projectId.value });
}
watch(activeChat, () => {
  if (ready) {
    tell();
  }
});

/** Reads the layout of the project; a failed read shows a default and writes nothing until a read succeeds. */
async function load(): Promise<void> {
  const at = projectId.value;
  ready = false;
  // a window that is not the first one reads its layout once it knows its own tabs: a new window starts with them
  if (props.win !== undefined && tiled.value && !props.win.ready.value) {
    return;
  }
  if (agent.value.connection !== 'online') {
    // no link yet: a default for now, read when the link is up (the watch below), no error to show
    apply(fallback());
    return;
  }
  reading = true;
  // what was written as a view was left goes first: read before it, the layout would come back as it was
  const before = lastWrites.get(props.session);
  if (before !== undefined) {
    await Promise.race([before, new Promise(resolve => setTimeout(resolve, TRY_AGAIN))]);
  }
  const got = await props.session.layout(at, winId).finally(() => {
    reading = false;
  });
  if (at !== projectId.value || left) {
    queued = [];
    return;
  }
  if (got === null) {
    if (readTries === 0) {
      apply(fallback());
    }
    if (readTries < TRIES) {
      clearTimeout(readTimer ?? undefined);
      readTimer = setTimeout(() => {
        if (!ready && !reading) {
          void load();
        }
      }, TRY_AGAIN * 2 ** readTries++);
    }
    return;
  }
  readTries = 0;
  writtenVersion = got.version;
  dropped.value = got.dropped.length > 0;
  const read = readEnvelope(got.layout);
  apply(read === null || read.panes.length === 0 ? fallback() : read);
  ready = true;
  tell();
  // what was opened while the layout was read joins it now
  const waiting = queued;
  queued = [];
  for (const q of waiting) {
    openChat(q.chat, q.direction);
  }
}

/** A layout to start with: a window given its tabs shows them, else the first chat of the project. */
function fallback(): Envelope {
  const own = props.win?.self.value.chats ?? [];
  return own.length > 0 && !(props.win?.main ?? true) ? preset(own.length > 1 ? 'columns' : 'one', own) : preset('one', starting.value.slice(0, 1));
}

/** Sends a layout to the server; the last one of the session is known to whoever reads next, this view or the one after it. */
function send(at: number | null, next: Envelope): Promise<number | null> {
  const sent = props.session.putLayout(at, next, winId);
  lastWrites.set(props.session, sent.catch(() => null));
  return sent;
}
/** Writes what stands on the screen, if the server has not got it. */
function rewrite(): void {
  const now = api.value !== null ? current(api.value) : env.value;
  if (now !== null && saveTimer === null) {
    write(projectId.value, now);
  }
}
/** Writes a change that waits for its moment: the view, the project or the page is being left. */
function flush(at: number | null): void {
  if (saveTimer === null) {
    return;
  }
  clearTimeout(saveTimer);
  saveTimer = null;
  const dock = api.value;
  if (!ready || dock === null) {
    return;
  }
  const last = current(dock);
  const json = JSON.stringify(last);
  if (json !== lastJson) {
    lastJson = json;
    void send(at, last);
  }
}
const onHide = (): void => flush(projectId.value);

/** Writes the layout of the project, if it changed since it was last read or written. */
function write(at: number | null, next: Envelope): void {
  const json = JSON.stringify(next);
  if (!ready || at !== projectId.value || json === lastJson) {
    return;
  }
  lastJson = json;
  writing += 1;
  void send(at, next).then((v) => {
    writing -= 1;
    if (v !== null) {
      writtenVersion = v;
      writeTries = 0;
    } else if (lastJson === json && at === projectId.value && !left) {
      // not taken: it is not kept, and is written again
      lastJson = '';
      if (writeTries < TRIES) {
        clearTimeout(writeTimer ?? undefined);
        writeTimer = setTimeout(rewrite, TRY_AGAIN * 2 ** writeTries++);
      }
    }
    // a notice held back while the write was on its way: another device wrote after this one
    if (writing === 0 && at === projectId.value) {
      takeChange();
    }
  });
}

/**
 * Reads the layout again when a device other than this one changed it. What is changed here and not written yet goes
 * first: it is written over the other one. A read that failed leaves the consoles as they are.
 */
function takeChange(): void {
  const known = own(agent.value.layouts, layoutKey(projectId.value, winId));
  if (known?.stale !== true || known.version === writtenVersion || writing > 0 || saveTimer !== null) {
    return;
  }
  if (rereading) {
    oncemore = true;
  } else if (ready) {
    void reread();
  } else if (!reading) {
    void load();
  }
}
/** another device wrote while this one was changing its own */
let missed: unknown = null;
/** and wrote again while its layout was being read */
let oncemore = false;

async function reread(): Promise<void> {
  const at = projectId.value;
  [rereading, oncemore] = [true, false];
  const got = await props.session.layout(at, winId).finally(() => {
    rereading = false;
  });
  if (at !== projectId.value || !ready || got === null) {
    return;
  }
  const next = readEnvelope(got.layout);
  if (writing > 0 || saveTimer !== null) {
    missed = got;
    return;
  }
  missed = null;
  writtenVersion = got.version;
  dropped.value = got.dropped.length > 0;
  if (next !== null) {
    takeTheirs(next);
  }
  if (oncemore) {
    takeChange();
  }
}

/** Puts on the screen what another device changed, and no more than that: a panel built anew reads everything again. */
function takeTheirs(next: Envelope): void {
  const dock = api.value;
  if (dock === null) {
    const on = tab.value;
    apply(next);
    tab.value = next.panes.find(p => p.id === on)?.id ?? tab.value;
    return;
  }
  const mine = current(dock);
  const change = takes(mine, next);
  if (change === 'tiling') {
    apply(keepActive(next, mine));
    tell();
    return;
  }
  if (change === 'panes') {
    for (const p of next.panes) {
      const panel = dock.getPanel(p.id);
      if (panel !== undefined && (panel.params as { chat?: string } | undefined)?.chat !== p.chat) {
        panel.api.updateParameters({ chat: p.chat });
        panel.api.setTitle(titleOf(p.chat));
      }
    }
    zooms.value = zoomsOf(next);
    env.value = keepActive(next, mine);
    readOpened();
    activeWide.value = (dock.activePanel?.params as { chat?: string } | undefined)?.chat ?? null;
    lastJson = JSON.stringify(current(dock));
  }
}

function save(): void {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
  }
  const at = projectId.value;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const dock = api.value;
    if (dock === null || at !== projectId.value) {
      return;
    }
    const next = current(dock);
    env.value = next;
    write(at, next);
    // nothing of this device was to be written after all: what another one wrote is taken
    if (writing === 0 && missed !== null) {
      void reread();
    } else {
      takeChange();
    }
  }, SAVE_AFTER);
}

function onReady(e: DockviewReadyEvent): void {
  api.value = e.api;
  followGroups(e.api, () => api.value === e.api);
  e.api.onDidLayoutChange(() => {
    readOpened();
    const now = Date.now() < settling && ready && env.value !== null ? current(e.api) : null;
    if (now !== null && sameTiling(now.tree, env.value!.tree, false) && now.panes.length === env.value!.panes.length
      && now.panes.every(p => env.value!.panes.some(o => o.id === p.id && o.chat === p.chat && o.zoom === p.zoom))) {
      lastJson = JSON.stringify(now);
    } else {
      save();
    }
    tellWindow();
  });
  // spec: brief/client-app.md#окна-приложения (main repository) — a console dragged to another window moves there; let
  //       go out of every window — a new window (the desktop)
  e.api.onWillDragPanel((drag) => {
    const chat = (drag.panel.params as { chat?: string } | undefined)?.chat;
    if (props.win !== undefined && tiled.value && chat !== undefined && drag.nativeEvent instanceof DragEvent) {
      props.win.dragStart(drag.nativeEvent, chat);
      draggedChat = chat;
    }
  });
  e.api.onUnhandledDragOver((over) => {
    if (props.win !== undefined && tiled.value && over.nativeEvent instanceof DragEvent && props.win.carriesTab(over.nativeEvent.dataTransfer) && !overTree(over.nativeEvent.target)) {
      over.accept();
    }
  });
  e.api.onDidDrop((drop) => {
    const got = drop.nativeEvent instanceof DragEvent ? props.win?.dropped(drop.nativeEvent.dataTransfer) ?? null : null;
    if (got === null || props.win === undefined) {
      return;
    }
    const at = drop.group ?? e.api.activeGroup;
    const where = drop.position === 'center' ? undefined : drop.position;
    const there = e.api.panels.find(p => (p.params as { chat?: string } | undefined)?.chat === got.chat);
    // a file of the tree that has its tab already: the tab goes where the file was let go
    if (there !== undefined && at !== undefined && got.from === props.win.id && (where !== undefined || there.group.id !== at.id) && (there.group.id !== at.id || at.panels.length > 1)) {
      there.api.moveTo({ group: at, position: drop.position });
    }
    if (previewFile.value === got.chat) {
      previewFile.value = null;
    }
    if (!e.api.panels.some(p => (p.params as { chat?: string } | undefined)?.chat === got.chat)) {
      e.api.addPanel({
        id: paneId(),
        component: CONSOLE_COMPONENT,
        title: titleOf(got.chat),
        params: { chat: got.chat },
        renderer: 'always',
        ...(at === undefined ? {} : { position: where === undefined ? { referenceGroup: at.id } : { referenceGroup: at.id, direction: where } }),
      });
    }
    props.win.took(got.chat, got.from);
  });
  // the pane made active (a click, Ctrl+Alt+arrows, a chat opened from the palette) gets the caret in its input, so the
  // person types at once; the focus is not taken from a field or a dialog outside the tiling
  // spec: brief/client-app.md#вид-консоль (main repository) — щелчок по консоли и сразу ввод
  e.api.onDidActivePanelChange((change) => {
    const chat = (change.panel?.params as { chat?: string } | undefined)?.chat;
    activeWide.value = chat ?? null;
    const now = document.activeElement;
    if (chat === undefined || (now !== null && now !== document.body && now.closest('.m-dockview') === null)) {
      return;
    }
    queueMicrotask(() => {
      [...document.querySelectorAll<HTMLTextAreaElement>('[data-console] textarea[data-console-input]')]
        .find(el => el.closest<HTMLElement>('[data-console]')?.dataset.console === chat)
        ?.focus({ preventScroll: true });
    });
  });
  if (env.value !== null) {
    apply(env.value);
  }
}

watch(projectId, (now, before) => {
  if (before !== undefined) {
    // the project chosen is kept at once, also when its layout cannot be read now; its console follows when it is read
    place.set({ shown: now === null ? null : { kind: 'project', id: now }, project: now });
  }
  // a change not yet written belongs to the project left: it is written there now, not lost
  if (before !== undefined) {
    flush(before);
  }
  clearTimeout(readTimer ?? undefined);
  clearTimeout(writeTimer ?? undefined);
  [readTries, writeTries] = [0, 0];
  // the tiles of the old project are not the layout of the new one
  missed = null;
  ready = false;
  queued = [];
  env.value = null;
  api.value?.clear();
  void load();
}, { immediate: true });

// the link is back after a failed read: read again
watch(() => agent.value.connection === 'online', (online) => {
  if (online && !ready) {
    readTries = 0;
    void load();
  } else if (online) {
    writeTries = 0;
    rewrite();
  }
});
// the window knows its tabs: it reads its layout now
watch(() => props.win?.ready.value === true, (known) => {
  if (known && !ready && !reading) {
    void load();
  }
});

// another device of the member changed the layout of this project: take it
// The server tells every device of the member, the writing one too, and the notice comes before the answer to the
// write: while a write of this view is on its way the notice waits for its version, or the view would take its own
// change for another's and build its consoles anew.
watch(() => own(agent.value.layouts, layoutKey(projectId.value, winId)), () => {
  if (writing === 0) {
    takeChange();
  }
});

// the tiling is gone on a narrow screen: nothing may reach the disposed dockview
watch(narrow, (isNarrow) => {
  if (isNarrow) {
    api.value = null;
  }
});

// a pane whose chat left the list (deleted, access taken away) goes
watch(() => agent.value.chats, () => {
  const dock = api.value;
  if (env.value === null || agent.value.connection !== 'online') {
    return;
  }
  const personal = agent.value.member === null ? null : personalChat(agent.value.member.id);
  // a panel or a file is no chat: the server drops it from the layout when its context is no longer seen
  const gone = (chat: string): boolean => chat !== personal && !isOwnPane(chat) && !Object.hasOwn(agent.value.chats, chat);
  if (narrow.value) {
    dropNarrow(gone);
    return;
  }
  if (dock === null) {
    return;
  }
  for (const p of env.value.panes) {
    if (gone(p.chat)) {
      const panel = dock.getPanel(p.id);
      if (panel !== undefined) {
        dock.removePanel(panel);
      }
    }
  }
});

/** Takes consoles off the layout where there is no tiling to do it. */
function dropNarrow(gone: (chat: string) => boolean): void {
  if (env.value === null || !env.value.panes.some(p => gone(p.chat))) {
    return;
  }
  const next = withZooms(withoutChats(env.value, gone), zooms.value);
  env.value = next;
  tab.value = next.panes.find(p => p.id === tab.value)?.id ?? next.panes[0]?.id ?? null;
  write(projectId.value, next);
}

// --- actions

function openChat(chat: string, direction: 'right' | 'below' | 'within' = 'right', by?: string): void {
  paletteOpen.value = false;
  // not read yet: it joins the layout once that is here
  if (!ready && !queued.some(q => q.chat === chat)) {
    queued.push({ chat, direction });
  }
  if (reading) {
    return;
  }
  if (narrow.value) {
    const known = env.value?.panes.find(p => p.chat === chat);
    if (known !== undefined) {
      tab.value = known.id;
      return;
    }
    // no tiling here: the chat takes a place in the layout and is the tab on screen
    const next = withZooms(withPane(env.value ?? preset('one', []), chat), zooms.value);
    env.value = next;
    tab.value = next.panes.at(-1)?.id ?? null;
    write(projectId.value, next);
    return;
  }
  const dock = api.value;
  if (dock === null) {
    return;
  }
  const existing = dock.panels.find(p => (p.params as { chat?: string } | undefined)?.chat === chat);
  if (existing !== undefined) {
    existing.api.setActive();
    return;
  }
  const active = (by === undefined ? undefined : dock.getPanel(by)) ?? dock.activePanel;
  dock.addPanel({
    id: paneId(),
    component: CONSOLE_COMPONENT,
    title: titleOf(chat),
    params: { chat },
    renderer: 'always',
    ...(active === undefined ? {} : { position: { referencePanel: active.id, direction } }),
  });
  relayout(dock, () => api.value === dock);
}

/**
 * Panels beside the consoles — jobs, daemons, subagents, machines, browser tabs, files, skills, MCP: the project's in a
 * project, else the member's own, or the agent's for skills, which have no personal context. Its context is switched
 * in the panel and kept in the layout as `<kind>:<context>`. One menu opens them; an open kind is marked there.
 * spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
 */
const panelsOffered = computed<PaneKind[]>(() => {
  if (agent.value.member === null) {
    return [];
  }
  const inProject = projectId.value !== null;
  return [
    ...(agent.value.features.includes('explorer') ? ['files' as const] : []),
    ...(agent.value.features.includes('explorer.history') ? ['commits' as const] : []),
    ...(agent.value.features.includes('jobs') ? ['jobs' as const] : []),
    ...(agent.value.features.includes('daemons') ? ['daemons' as const] : []),
    ...(agent.value.features.includes('subagents') ? ['subagents' as const] : []),
    ...(agent.value.features.includes('machines') ? ['machines' as const] : []),
    ...(agent.value.features.includes('browser.tabs') ? ['browser' as const] : []),
    ...(inProject || agent.value.manage.includes('skills') ? ['skills' as const] : []),
    ...(inProject || agent.value.manage.includes('mcp') ? ['mcp' as const] : []),
  ];
});
const menuKinds = computed(() => panelsOffered.value);
/** the kinds of panel open in this project now */
const openedKinds = computed<ReadonlySet<PaneKind>>(() => new Set([...opened.value].map(paneKindOf).filter((k): k is PaneKind => k !== null)));
function newPanel(kind: PaneKind, direction: 'right' | 'below' | 'within' = 'within'): void {
  const member = agent.value.member;
  if (member === null) {
    return;
  }
  const context = projectId.value !== null ? 'project:' + String(projectId.value) : kind === 'skills' ? 'global' : 'member:' + String(member.id);
  openChat(paneOf(kind, context), direction);
}

// --- the files opened from the panel of files

/** the file of the tab of preview: the next file opened by a click takes its place */
const previewFile = ref<string | null>(null);
/** the file the keyboard goes to */
const focusFile = ref<string | null>(null);

/** Puts another pane in the place of one, in the tiling or in the tabs of a narrow screen; false — there is no such pane. */
function swapPane(from: string, to: string): boolean {
  // the place keeps its size, whatever comes to stand in it
  const zoom = zoomOf(from);
  if (narrow.value) {
    const now = env.value;
    if (now === null || !now.panes.some(p => p.chat === from) || now.panes.some(p => p.chat === to)) {
      return false;
    }
    zooms.value = { ...zooms.value, [to]: zoom };
    const next = withZooms({ ...now, panes: now.panes.map(p => (p.chat === from ? { ...p, chat: to } : p)) }, zooms.value);
    env.value = next;
    write(projectId.value, next);
    return true;
  }
  const dock = api.value;
  const panel = dock?.panels.find(p => (p.params as { chat?: string } | undefined)?.chat === from);
  if (dock === null || dock === undefined || panel === undefined || dock.panels.some(p => (p.params as { chat?: string } | undefined)?.chat === to)) {
    return false;
  }
  zooms.value = { ...zooms.value, [to]: zoom };
  panel.api.updateParameters({ chat: to });
  panel.api.setTitle(titleOf(to));
  if (activeWide.value === from) {
    activeWide.value = to;
  }
  readOpened();
  save();
  tellWindow();
  return true;
}

/**
 * Opens a file: a click takes the tab of preview, the same file asked for again keeps it; Enter and the menu open a tab
 * of its own. A new tab stands with the files already open, the first one beside the tree.
 *
 * spec: brief/client-app.md#вкладка-файла-и-редактор (main repository)
 */
function openFile(pane: string, how: 'preview' | 'stay' | 'beside'): void {
  focusFile.value = how === 'preview' ? null : pane;
  const isOpen = opened.value.has(pane);
  if (isOpen && previewFile.value === pane && (how !== 'preview' || activeFile.value === pane)) {
    previewFile.value = null;
  }
  if (!isOpen && how === 'preview') {
    const last = previewFile.value;
    previewFile.value = pane;
    if (last !== null && opened.value.has(last) && swapPane(last, pane)) {
      activeFile.value = pane;
      openChat(pane);
      return;
    }
  }
  activeFile.value = pane;
  const beside = how === 'beside' ? undefined : api.value?.panels.find(p => filePaneOf((p.params as { chat?: string } | undefined)?.chat) !== null);
  if (!isOpen && !narrow.value && beside !== undefined) {
    openChat(pane, 'within', beside.id);
  } else {
    openChat(pane, 'right');
  }
}
/** the file looked at last: marked in the tree while the person is in the tree itself */
const activeFile = ref<string | null>(null);
// a file with another name stays in its tab
watch(() => editsOf(props.session).renamed.value, (r) => {
  for (const pane of r === null ? [] : [...opened.value]) {
    const to = movedPane(pane, r!.source, r!.from, r!.to);
    if (to !== null && swapPane(pane, to)) {
      for (const held of [previewFile, activeFile, focusFile]) {
        held.value = held.value === pane ? to : held.value;
      }
    }
  }
}, { flush: 'sync' });
watch(activeChat, (chat) => {
  if (filePaneOf(chat) !== null) {
    activeFile.value = chat;
  }
});
// on a narrow screen the step back from a file is the tree it was opened from, from a commit — the list
const treeTab = computed(() => {
  const file = narrow.value ? filePaneOf(activeChat.value) : null;
  const panel = (kind: PaneKind) => env.value?.panes.find(p => paneKindOf(p.chat) === kind);
  return file === null ? null : (file.view === 'commit' || file.view === 'compare' ? panel('commits') : undefined) ?? panel('files') ?? null;
});
useBack(() => treeTab.value !== null, () => {
  tab.value = treeTab.value?.id ?? tab.value;
});

/** A panel switched to another context: its id in the layout changes with it. */
function switchJobs(from: string, context: string): void {
  const kind = paneKindOf(from);
  if (kind === null) {
    return;
  }
  swapPane(from, paneOf(kind, context));
}

async function newConsole(direction: 'right' | 'below' = 'right'): Promise<void> {
  // the number after the largest one in use: counting the chats repeated a name after one was deleted
  const prefix = t('console.title') + ' ';
  const n = 1 + Math.max(0, ...Object.values(agent.value.chats).filter(c => c.project === projectId.value && c.title.startsWith(prefix))
    .map(c => Number(c.title.slice(prefix.length))).filter(x => Number.isSafeInteger(x)));
  const chat = await props.session.createChat('private', prefix + String(n), projectId.value);
  if (chat === null) {
    return;
  }
  openChat(chat.id, direction);
}

function usePreset(kind: Preset | 'reset'): void {
  paletteOpen.value = false;
  const next = preset(kind === 'reset' ? 'one' : kind, starting.value);
  const before = lastJson;
  apply(next);
  // the chosen layout is written, though applying it set what was last written
  lastJson = before;
  write(projectId.value, api.value === null ? next : current(api.value));
}

function closeActive(): void {
  const dock = api.value;
  const active = dock?.activePanel;
  if (dock !== null && active !== undefined) {
    closePane((active.params as { chat?: string } | undefined)?.chat ?? null, () => dock.removePanel(active));
  }
}
/** the tab being closed whose text is not saved, and what closes it */
const closing = shallowRef<{ pane: string; close: () => void } | null>(null);
function closePane(pane: string | null, close: () => void): void {
  if (pane !== null && unsavedOf(props.session, pane) !== undefined) {
    closing.value = { pane, close };
  } else {
    close();
  }
}
function closed(): void {
  closing.value?.close();
  closing.value = null;
}

/** To the archive: its console goes, the chat stays in the archive of the chat view. */
async function archive(chat: string): Promise<void> {
  if (!await props.session.archiveChat(chat, true)) {
    return;
  }
  if (narrow.value) {
    dropNarrow(c => c === chat);
    return;
  }
  const panel = api.value?.panels.find(p => (p.params as { chat?: string } | undefined)?.chat === chat);
  if (panel !== undefined) {
    api.value?.removePanel(panel);
  }
}

function toggleMaximize(panel: IDockviewPanel | undefined): void {
  const dock = api.value;
  if (dock === null || panel === undefined) {
    return;
  }
  if (dock.hasMaximizedGroup()) {
    dock.exitMaximizedGroup();
  } else {
    dock.maximizeGroup(panel);
  }
}

const actions = computed(() => [
  { label: t('console.new'), run: () => void newConsole('right') },
  { label: t('console.splitDown'), run: () => void newConsole('below') },
  ...panelsOffered.value.map(k => ({ label: t(PANEL_TITLE[k]), run: () => newPanel(k) })),
  { label: t('console.one'), run: () => usePreset('one') },
  { label: t('console.columns'), run: () => usePreset('columns') },
  { label: t('console.grid'), run: () => usePreset('grid') },
  { label: t('console.reset'), run: () => usePreset('reset') },
  // the size of the console on screen: the keys of a phone have no Ctrl
  { label: t('console.zoomIn'), run: () => zoomBy(activeChat.value, 1) },
  { label: t('console.zoomOut'), run: () => zoomBy(activeChat.value, -1) },
  { label: t('console.zoomReset'), run: () => zoomBy(activeChat.value, 0) },
  // what the menu of the tab offers, for the console on screen: a phone has no right button
  ...(activeChat.value === null ? [] : chatMenu(activeChat.value).flat().map(i => ({ label: i.label + ' — ' + titleOf(activeChat.value!), run: () => {
    paletteOpen.value = false;
    i.run();
  } }))),
]);
const paletteItems = computed(() => {
  const openers = chats.value.map(chat => ({ label: titleOf(chat), hint: t('kind.' + (own(agent.value.chats, chat) === undefined ? 'personal' : markOf(own(agent.value.chats, chat)!))), run: () => openChat(chat) }));
  return [...openers, ...actions.value.map(a => ({ ...a, hint: '' }))].filter(i => matchesParts(query.value, `${i.label} ${i.hint}`)).slice(0, 30);
});

function onKey(e: KeyboardEvent): void {
  // AltGr comes as Ctrl+Alt on Windows: it types characters, it is not a shortcut
  if (e.defaultPrevented || e.getModifierState('AltGraph')) {
    return;
  }
  // Ctrl with +, − and 0 sizes the console on screen and leaves the page as it is; without a console the keys are the
  // browser's
  const size = (e.ctrlKey || e.metaKey) && !e.altKey
    ? ({ Equal: 1, NumpadAdd: 1, Minus: -1, NumpadSubtract: -1, Digit0: 0, Numpad0: 0 } as Record<string, 1 | -1 | 0 | undefined>)[e.code]
    : undefined;
  if (size !== undefined && activeChat.value !== null) {
    e.preventDefault();
    zoomBy(activeChat.value, size);
    return;
  }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyK') {
    e.preventDefault();
    query.value = '';
    paletteOpen.value = true;
    return;
  }
  if (!e.ctrlKey || !e.altKey || e.metaKey) {
    return;
  }
  const dock = api.value;
  if (e.code === 'ArrowRight' || e.code === 'ArrowDown') {
    e.preventDefault();
    dock?.moveToNext({ includePanel: true });
  } else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') {
    e.preventDefault();
    dock?.moveToPrevious({ includePanel: true });
  } else if (e.code === 'Backslash') {
    e.preventDefault();
    void newConsole('right');
  } else if (e.code === 'Minus') {
    e.preventDefault();
    void newConsole('below');
  } else if (e.code === 'KeyW') {
    e.preventDefault();
    closeActive();
  }
}

let media: MediaQueryList | null = null;
const onMedia = (e: MediaQueryListEvent): void => {
  narrow.value = e.matches;
};
// --- the windows of the app: the consoles of this window are its tabs; one taken by another window goes from here
let draggedChat: string | null = null;
/** A file of the tree: a pane takes it, and let go out of every window it opens in a new one (the desktop). */
function onFileDrag(pane: string, e: DragEvent): void {
  if (props.win !== undefined && tiled.value) {
    props.win.dragStart(e, pane, true);
    draggedChat = pane;
  }
}
function onDragEnd(): void {
  if (draggedChat !== null) {
    props.win?.dragEnd(draggedChat);
    draggedChat = null;
  }
}
/** Tells the window the chats of its consoles and the one on screen. */
function tellWindow(): void {
  if (props.win === undefined || !tiled.value || narrow.value || !ready) {
    return;
  }
  const panes = (api.value?.panels ?? []).map(p => (p.params as { chat?: string } | undefined)?.chat).filter((c): c is string => c !== undefined);
  props.win.update({ view: 'console', chats: panes, active: activeWide.value ?? panes[0] ?? null });
}
const stopTaken = props.win?.onTaken((chat) => {
  if (narrow.value) {
    dropNarrow(c => c === chat);
    return;
  }
  const panel = api.value?.panels.find(p => (p.params as { chat?: string } | undefined)?.chat === chat);
  if (panel !== undefined) {
    api.value?.removePanel(panel);
  }
});
const stopTake = props.win?.onTake((chat) => {
  openChat(chat);
});

onMounted(() => {
  window.addEventListener('dragend', onDragEnd, true);
  window.addEventListener('keydown', onKey);
  window.addEventListener('pagehide', onHide);
  media = window.matchMedia(NARROW);
  media.addEventListener('change', onMedia);
  // not passive: the wheel with Ctrl must not zoom the page
  screen.value?.addEventListener('wheel', onWheel, { passive: false });
});
// the tiling still stands here: what waits to be written is written, not lost
onBeforeUnmount(() => {
  flush(projectId.value);
  left = true;
  clearTimeout(readTimer ?? undefined);
  clearTimeout(writeTimer ?? undefined);
});
onUnmounted(() => {
  window.removeEventListener('dragend', onDragEnd, true);
  window.removeEventListener('pagehide', onHide);
  stopTaken?.();
  stopTake?.();
  window.removeEventListener('keydown', onKey);
  media?.removeEventListener('change', onMedia);
});

const presetItems = computed(() => [[
  { label: t('console.one'), icon: 'i-lucide-square', onSelect: () => usePreset('one') },
  { label: t('console.columns'), icon: 'i-lucide-columns-2', onSelect: () => usePreset('columns') },
  { label: t('console.grid'), icon: 'i-lucide-layout-grid', onSelect: () => usePreset('grid') },
], [
  { label: t('console.reset'), icon: 'i-lucide-rotate-ccw', onSelect: () => usePreset('reset') },
]]);
</script>

<template>
  <div ref="screen" class="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-clip" data-console-screen>
    <div class="flex shrink-0 flex-wrap items-center gap-2 border-b border-default px-3 py-1.5">
      <ProjectMenu :session="session" :project="projectId" :fixed="bound" @pick="projectId = $event" />
      <ChatMenu :session="session" :project="projectId" :opened="opened" @pick="openChat($event)" />
      <UButton size="sm" icon="i-lucide-square-terminal" data-console-new @click="newConsole('right')">{{ t('console.new') }}</UButton>
      <PanelMenu :kinds="menuKinds" :opened="openedKinds" @pick="newPanel($event)" />
      <UDropdownMenu :items="presetItems">
        <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-layout-dashboard" data-console-layouts>{{ t('console.layouts') }}</UButton>
      </UDropdownMenu>
      <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-command" :aria-label="t('console.palette')" :title="t('console.palette')" data-console-palette @click="query = ''; paletteOpen = true" />
      <span class="ms-auto hidden truncate text-xs text-dimmed xl:inline">{{ t('console.keys') }}</span>
    </div>
    <p v-if="dropped" class="shrink-0 bg-warning/10 px-3 py-1 text-xs text-warning">{{ t('console.dropped') }}</p>

    <template v-if="narrow">
      <div class="flex shrink-0 gap-1 overflow-x-auto border-b border-default px-2 py-1" role="tablist" data-console-tabs>
        <template v-for="p in env?.panes ?? []" :key="p.id">
          <span v-if="renaming === p.id" class="flex shrink-0 items-center px-1" :data-console-renaming="p.chat">
            <InlineTitle :value="titleOf(p.chat)" :max="120" @save="rename(p.chat, $event)" @cancel="renaming = null" />
          </span>
          <button
            v-else
            type="button"
            role="tab"
            :aria-selected="tab === p.id"
            class="shrink-0 rounded px-2 py-0.5 text-xs"
            :class="tab === p.id ? 'bg-elevated font-medium' : 'text-muted'"
            :title="canRename(p.chat) ? t('console.renameHint') : undefined"
            :data-console-tab-chat="p.chat"
            @click="tab = p.id"
            @dblclick="renaming = canRename(p.chat) ? p.id : null"
          >
            <UIcon v-if="markOn(p.chat) !== null" :name="MARK_ICONS[markOn(p.chat)!]" class="me-1 align-[-2px]" :data-console-tab-mark="markOn(p.chat)" />{{ titleOf(p.chat) }}
          </button>
        </template>
      </div>
      <template v-for="p in env?.panes ?? []" :key="p.id">
        <PanelView v-if="tab === p.id && isOwnPane(p.chat)" class="min-h-0 flex-1" :session="session" :chat="p.chat" :zoom="zoomOf(p.chat)" :images="images" :download="download" :current="activeFile" :focus="focusFile === p.chat" @file="openFile" @context="switchJobs(p.chat, $event)" @skill="openSkill" @run="openPart" />
        <ConsolePane
          v-else-if="tab === p.id"
          class="min-h-0 flex-1"
          :session="session"
          :chat="p.chat"
          :zoom="zoomOf(p.chat)"
          v-bind="paneProps(p.chat)"
          :open-link="openLink"
          :resolve-image="images.resolver(p.chat)"
          :images="images"
          :viewer="viewer"
          :download="download"
          :drafts="drafts"
          :history="history"
          @zoom="setZoom(p.chat, 100)"
        />
      </template>
      <p v-if="(env?.panes.length ?? 0) === 0" class="p-4 text-sm text-muted">{{ t('console.empty') }}</p>
    </template>

    <DockviewVue v-else class="dockview-theme-dark m-dockview min-h-0 flex-1" :theme="THEME" :disable-floating-groups="true" @ready="onReady">
      <template #panel-console="{ params, api: panel }">
        <PanelView v-if="isOwnPane(params.chat)" :session="session" :chat="params.chat" :zoom="zoomOf(params.chat)" :images="images" :download="download" :current="activeFile" :focus="focusFile === params.chat" beside @drag="onFileDrag" @file="openFile" @context="switchJobs(params.chat, $event)" @skill="openSkill" @run="openPart" />
        <ConsolePane
          v-else
          :session="session"
          :panel="panel"
          :chat="params.chat"
          :zoom="zoomOf(params.chat)"
          v-bind="paneProps(params.chat)"
          :open-link="openLink"
          :resolve-image="images.resolver(params.chat)"
          :images="images"
          :viewer="viewer"
          :download="download"
          :drafts="drafts"
          :history="history"
          @zoom="setZoom(params.chat, 100)"
        />
      </template>
      <template #defaultTab="{ api: pane, params }">
        <ConsoleTab
          :title="titleOf((params as { chat: string }).chat)"
          :mark="markOn((params as { chat: string }).chat)"
          :unread="(own(session.agent.value.chats, (params as { chat: string }).chat)?.unread ?? 0) > 0"
          :can-rename="canRename((params as { chat: string }).chat)"
          :menu="() => chatMenu((params as { chat: string }).chat)"
          :file="filePaneOf((params as { chat: string }).chat)?.path ?? null"
          :preview="previewFile === (params as { chat: string }).chat"
          :unsaved="unsavedOf(session, (params as { chat: string }).chat) !== undefined"
          @keep="previewFile = previewFile === (params as { chat: string }).chat ? null : previewFile"
          @rename="rename((params as { chat: string }).chat, $event)"
          @close="closePane((params as { chat: string }).chat, () => pane.close())"
        />
      </template>
      <template #rightHeaderActions="{ activePanel }">
        <button type="button" class="px-1 text-muted hover:text-default" :title="api?.hasMaximizedGroup() ? t('console.restore') : t('console.maximize')" data-console-maximize @click="toggleMaximize(activePanel)">⤢</button>
      </template>
      <template #watermark>
        <div class="flex h-full flex-col items-center justify-center gap-3 text-sm text-muted">
          <p>{{ t('console.empty') }}</p>
          <UButton size="sm" icon="i-lucide-square-terminal" @click="newConsole('right')">{{ t('console.new') }}</UButton>
        </div>
      </template>
    </DockviewVue>

    <ViewerPanel :viewer="viewer" :session="session" :images="images" :download="download" :mode="narrow ? 'full' : 'over'" />
    <CloseAsk :session="session" :pane="closing?.pane ?? null" @close="closed" @stay="closing = null" />
    <ChatAsk :session="session" :chat="deedChat" :deed="deed?.what ?? null" @close="deed = null" />
    <UModal v-model:open="paletteOpen" :title="t('console.palette')">
      <template #body>
        <UInput v-model="query" autofocus :placeholder="t('console.paletteHint')" class="mb-2 w-full" data-console-query @keydown.enter="paletteItems[0]?.run()" />
        <ul class="max-h-80 overflow-y-auto text-sm" data-console-palette-list>
          <li v-for="(i, n) in paletteItems" :key="n">
            <button type="button" class="flex w-full items-center gap-2 rounded px-2 py-1 text-start hover:bg-elevated" @click="i.run()">
              <span class="truncate">{{ i.label }}</span><span v-if="i.hint" class="ms-auto shrink-0 text-xs text-muted">{{ i.hint }}</span>
            </button>
          </li>
        </ul>
      </template>
    </UModal>
    <ChatMembers v-if="membersItem !== null && membersItem.kind === 'shared'" :open="true" :session="session" :chat="membersItem" @close="membersOf = null" />
  </div>
</template>
