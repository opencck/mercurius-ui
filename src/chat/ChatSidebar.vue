<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import UInput from '@nuxt/ui/components/Input.vue';
import { computed, onUnmounted, ref, watch } from 'vue';
import { useSidebarNodes } from '../app/nodes.js';
import { DEED_ICONS, deedsOf, mayManage, type Deed } from '../app/chat-deeds.js';
import { provideMenu, type MenuSections } from '../app/context-menu.js';
import { NO_SELECTION, select, type Selection } from '../app/selection.js';
import type { Session } from '../app/session.js';
import { ASKS_ICON, archiveNodeOf, mayCreateProject, mayDeleteProject, sidebarOf, type NodeKey, type SidebarChat, type SidebarGroup } from '../app/sidebar.js';
import { t } from '../i18n.js';
import { hasNews, own, personalChat } from '../state/index.js';
import { bringsFiles, filesOf } from '../app/drop.js';
import ChatAsk from './ChatAsk.vue';
import ChatCreate from './ChatCreate.vue';
import ConfirmDialog from './ConfirmDialog.vue';
import ProjectDeeds from './ProjectDeeds.vue';
import SidebarRow from './SidebarRow.vue';
import { fill } from './words.js';
import { windowItems } from '../app/windows-menu.js';
import type { AppWindow } from '../app/windows.js';

// The left side of the chat view: the private chat with the agent, search, a new chat, the pinned chats, then chats
// without a project and each project with its chats; archived ones folded at the end of their group. Several chats of
// the app are chosen with Ctrl (Cmd) and Shift, as in a file manager, and deleted or archived together; Del asks first.
// Projects are nodes of a tree, folded by default: an arrow (or the arrow keys) unfolds one, a folded one tells how many
// chats it has, the unread and a running turn; what the member unfolded is kept on the server for all their devices.
// spec: brief/client-app.md#вид-чат (main repository) — слева проекты и их чаты
// spec: brief/client-app.md#чаты-клиентского-приложения (main repository) — выбор нескольких чатов
const props = defineProps<{ session: Session; active: string | null; activeProject: number | null; /** the window of the app the list is in */ win?: AppWindow | undefined }>();
const emit = defineEmits<{ open: [chat: string]; files: [chat: string, files: File[]]; project: [project: number]; members: [chat: string] }>();

// files — from the system or a picture of another chat — dropped on a chat of the list open it and wait in its input
// spec: brief/client-app.md#перенос-картинки-в-другой-чат (main repository)
const over = ref<string | null>(null);
function chatUnder(e: DragEvent): string | null {
  const row = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-chat], [data-chat-personal]') : null;
  const id = row === null ? null : row.dataset.chat ?? personal.value;
  const may = id !== null && props.session.canAttach && (id === personal.value || (own(agent.value.chats, id)?.canWrite ?? false));
  return may && bringsFiles(e.dataTransfer, id) ? id : null;
}
function dragOver(e: DragEvent): void {
  over.value = chatUnder(e);
  if (over.value !== null) {
    e.preventDefault();
    e.dataTransfer!.dropEffect = 'copy';
  }
}
function dropped(e: DragEvent): void {
  const chat = chatUnder(e);
  over.value = null;
  if (chat !== null) {
    e.preventDefault();
    const files = filesOf(e.dataTransfer);
    if (files.length > 0) {
      emit('files', chat, files);
    }
  }
}

/** titles named in the question before deleting; the rest are counted */
const NAMED = 5;

const query = ref('');
const creating = ref(false);
const busy = ref(false);
const store = useSidebarNodes(props.session);
onUnmounted(() => store.stop());
const selection = ref<Selection>(NO_SELECTION);
const asking = ref(false);
const refusedText = ref('');

const agent = computed(() => props.session.agent.value);
/** a chat about to be shared or left, from the menu of its row */
const deed = ref<{ chat: string; what: Deed } | null>(null);
const deedChat = computed(() => (deed.value === null ? null : own(agent.value.chats, deed.value.chat) ?? null));
const view = computed(() => sidebarOf(agent.value, query.value, store.nodes.value, props.active));
const personal = computed(() => (agent.value.member === null ? null : personalChat(agent.value.member.id)));
const personalAsks = computed(() => personal.value !== null && own(agent.value.conversations, personal.value)?.status === 'waiting');
const projects = computed(() => Object.values(agent.value.projects).sort((a, b) => a.name.localeCompare(b.name)));
const online = computed(() => agent.value.connection === 'online');

/** the rows as they are on screen now, top to bottom: the order a Shift range follows */
const order = computed(() => {
  const ids = view.value.pinned.map(c => c.chat.id);
  for (const g of view.value.groups) {
    if (g.open) {
      ids.push(...g.chats.map(c => c.chat.id));
    }
    if (g.open && g.archiveOpen) {
      ids.push(...g.archived.map(c => c.chat.id));
    }
  }
  return ids;
});
/** a chat the member manages may be chosen: what is chosen is archived and deleted; a place of a messenger is not */
const choosable = (chat: string): boolean => {
  const item = own(agent.value.chats, chat);
  return item !== undefined && mayManage(item);
};
const chosen = computed(() => new Set(selection.value.ids));
const titles = computed(() => selection.value.ids.map(id => own(agent.value.chats, id)?.title ?? id));

// a choice made over other rows does not carry over to a new search
watch(query, () => {
  selection.value = NO_SELECTION;
});
// chats that left the list leave the choice
watch(() => agent.value.chats, () => {
  const left = selection.value.ids.filter(id => own(agent.value.chats, id) !== undefined);
  if (left.length !== selection.value.ids.length) {
    selection.value = { ids: left, anchor: selection.value.anchor };
  }
});

/** Opens or folds a node: the member's choice, kept for all their devices. */
function fold(key: NodeKey, open: boolean): void {
  store.set(key, open);
}

/** Right and left on the head of a group open and fold it, as in a tree. */
function onNodeKey(g: SidebarGroup, e: KeyboardEvent): void {
  if (e.key === 'ArrowRight' && !g.open) {
    e.preventDefault();
    fold(g.key, true);
  } else if (e.key === 'ArrowLeft' && g.open) {
    e.preventDefault();
    fold(g.key, false);
  }
}

function pick(chat: string, e: MouseEvent): void {
  if (e.ctrlKey || e.metaKey || e.shiftKey) {
    // a place of a messenger is not chosen, and a click with a modifier does not open it either
    if (choosable(chat)) {
      selection.value = select(selection.value, order.value.filter(choosable), chat, { ctrl: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey });
    }
    return;
  }
  selection.value = NO_SELECTION;
  emit('open', chat);
}

function onKey(e: KeyboardEvent): void {
  const field = e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable="true"]') !== null;
  if (field || selection.value.ids.length === 0) {
    return;
  }
  if (e.key === 'Escape') {
    selection.value = NO_SELECTION;
  } else if (e.key === 'Delete' || (e.key === 'Backspace' && e.metaKey)) {
    e.preventDefault();
    if (online.value) {
      asking.value = true;
    }
  }
}

const question = computed(() => {
  const named = titles.value.slice(0, NAMED).map(x => '«' + x + '»').join(', ');
  const rest = titles.value.length - NAMED;
  return fill('select.confirm', { titles: rest > 0 ? named + ' ' + fill('select.more', { n: rest }) : named });
});

async function removeChosen(): Promise<void> {
  asking.value = false;
  const ids = [...selection.value.ids];
  busy.value = true;
  const { deleted, refused } = await props.session.deleteChats(ids);
  busy.value = false;
  selection.value = NO_SELECTION;
  refusedText.value = refused.length === 0 ? '' : fill('select.refused', { titles: refused.map(id => own(agent.value.chats, id)?.title ?? id).join(', ') });
  if (props.active !== null && deleted.includes(props.active) && personal.value !== null) {
    emit('open', personal.value);
  }
}

async function archiveChosen(): Promise<void> {
  const ids = [...selection.value.ids];
  selection.value = NO_SELECTION;
  for (const id of ids) {
    await props.session.archiveChat(id, true);
  }
}

async function create(kind: 'private' | 'shared', title: string, project: number | null): Promise<void> {
  busy.value = true;
  const chat = await props.session.createChat(kind, title, project);
  busy.value = false;
  if (chat !== null) {
    creating.value = false;
    emit('open', chat.id);
  }
}

// spec: brief/client-app.md#создание-и-удаление-проекта-в-приложении (main repository)
const newProject = ref(false);
const deletingProject = ref<number | null>(null);
/** The menu of the head of a project: the function of its element is asked anew at each click. */
const heads = new Map<number, () => void>();
function headMenu(project: number | null, el: unknown): void {
  if (project === null) {
    return;
  }
  heads.get(project)?.();
  heads.delete(project);
  if (el instanceof HTMLElement) {
    heads.set(project, provideMenu(el, () => [
      [{ label: t('menu.open'), icon: 'i-lucide-folder-open', run: () => emit('project', project) }],
      ...(online.value && mayDeleteProject(agent.value, project) ? [[{ label: t('project.delete'), icon: 'i-lucide-trash-2', danger: true, run: () => { deletingProject.value = project; } }]] : []),
    ]));
  }
}

/** What the list adds to the menu of a row: the chosen chats together, or this one alone. */
function rowMenu(c: SidebarChat): MenuSections {
  // spec: brief/client-app.md#окна-приложения (main repository) — a chat of the list opens in a new window
  const windows = windowItems(props.win, c.chat.id, id => own(agent.value.chats, id)?.title ?? id, false);
  if (c.chat.kind === 'place' || !online.value) {
    return windows.length > 0 ? [windows] : [];
  }
  if (chosen.value.has(c.chat.id) && selection.value.ids.length > 1) {
    const n = selection.value.ids.length;
    return [[
      { label: t('action.archive') + ' (' + String(n) + ')', icon: 'i-lucide-archive', run: () => void archiveChosen() },
      { label: fill('select.deleteTitle', { n }), icon: 'i-lucide-trash-2', danger: true, run: () => { asking.value = true; } },
    ]];
  }
  const manages = mayManage(c.chat);
  return [
    windows,
    [
      ...deedsOf(props.session, c.chat).filter(d => d !== 'delete').map(d => ({ label: t('action.' + d), icon: DEED_ICONS[d], run: () => { deed.value = { chat: c.chat.id, what: d }; } })),
      ...(manages ? [{ label: t(c.chat.archived ? 'action.unarchive' : 'action.archive'), icon: 'i-lucide-archive', run: () => void props.session.archiveChat(c.chat.id, !c.chat.archived) }] : []),
    ],
    manages ? [{ label: t('action.delete'), icon: 'i-lucide-trash-2', danger: true, run: () => {
      selection.value = { ids: [c.chat.id], anchor: c.chat.id };
      asking.value = true;
    } }] : [],
  ].filter(s => s.length > 0);
}

const rowProps = (c: SidebarChat) => ({ session: props.session, item: c, active: c.chat.id === props.active, selected: chosen.value.has(c.chat.id), menu: () => rowMenu(c) });
</script>

<template>
  <nav class="flex h-full min-h-0 flex-col" :aria-label="t('chats')" data-chat-sidebar @keydown="onKey" @dragover="dragOver" @dragleave="over = null" @drop="dropped">
    <div class="space-y-2 border-b border-default p-3">
      <UInput v-model="query" icon="i-lucide-search" :placeholder="t('search')" size="sm" class="w-full" data-chat-search />
      <div class="flex gap-2">
        <UButton block size="sm" icon="i-lucide-plus" class="min-w-0 flex-1" data-new-chat @click="creating = true">{{ t('newChat') }}</UButton>
        <UButton v-if="mayCreateProject(agent)" size="sm" color="neutral" variant="outline" icon="i-lucide-folder-plus" class="shrink-0" :disabled="!online" :title="t('project.new')" :aria-label="t('project.new')" data-new-project @click="newProject = true" />
      </div>
    </div>
    <div v-if="selection.ids.length > 0" class="flex shrink-0 items-center gap-1 border-b border-default bg-primary/10 px-3 py-1.5 text-xs" role="toolbar" data-selection-bar>
      <span class="me-auto font-medium" data-selection-count>{{ fill('select.count', { n: selection.ids.length }) }}</span>
      <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-archive" :aria-label="t('action.archive')" :title="t('action.archive')" :disabled="!online" data-selection-archive @click="archiveChosen" />
      <UButton size="xs" color="error" variant="ghost" icon="i-lucide-trash-2" :aria-label="t('action.delete')" :title="t('action.delete') + ' (Del)'" :disabled="!online" data-selection-delete @click="asking = true" />
      <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('select.clear')" :title="t('select.clear') + ' (Esc)'" data-selection-clear @click="selection = NO_SELECTION" />
    </div>
    <p v-if="refusedText !== ''" class="shrink-0 px-3 py-1 text-xs text-warning" data-selection-refused>{{ refusedText }}</p>
    <div class="min-h-0 flex-1 space-y-4 overflow-y-auto p-2" :aria-multiselectable="true" role="listbox">
      <button
        v-if="personal !== null"
        type="button"
        class="flex w-full items-center gap-2 rounded px-2 py-1.5 text-start text-sm"
        :class="[personal === active ? 'bg-elevated font-medium' : 'hover:bg-elevated/60', over === personal ? 'ring-2 ring-primary' : '']"
        data-chat-personal
        @click="selection = NO_SELECTION; emit('open', personal)"
      >
        <UIcon name="i-lucide-bot" class="shrink-0" />
        <span class="truncate">{{ t('privateChat') }}</span>
        <span v-if="personalAsks" class="inline-flex shrink-0 text-warning" role="img" :title="t('status.waiting')" :aria-label="t('status.waiting')" data-asks><UIcon :name="ASKS_ICON" /></span>
      </button>

      <p v-if="view.empty && query === ''" class="px-2 text-sm text-muted" data-no-chats>{{ t('noChats') }}</p>
      <p v-else-if="view.pinned.length === 0 && view.groups.length === 0" class="px-2 text-sm text-muted">{{ t('nothingFound') }}</p>

      <section v-if="view.pinned.length > 0" data-pinned>
        <h3 class="mb-1 flex items-center gap-1 px-2 text-xs text-dimmed"><UIcon name="i-lucide-pin" />{{ t('pinned') }}</h3>
        <ul>
          <li v-for="c in view.pinned" :key="c.chat.id">
            <SidebarRow v-bind="rowProps(c)" :class="over === c.chat.id ? 'ring-2 ring-primary' : ''" @pick="pick" @members="emit('members', $event)" />
          </li>
        </ul>
      </section>

      <section v-for="g in view.groups" :key="String(g.project)" :data-group="g.project ?? 'none'">
        <h3 :ref="el => headMenu(g.project, el)" class="mb-1 flex items-center gap-0.5 px-1 text-xs text-dimmed">
          <button
            type="button"
            class="shrink-0 rounded p-0.5 hover:text-default"
            :aria-expanded="g.open"
            :aria-label="t(g.open ? 'tree.fold' : 'tree.unfold')"
            :data-node="g.key"
            @click="fold(g.key, !g.open)"
            @keydown="onNodeKey(g, $event)"
          >
            <UIcon :name="g.open ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" />
          </button>
          <button v-if="g.project === null" type="button" class="min-w-0 truncate text-start hover:text-default" @click="fold(g.key, !g.open)">{{ t('noProject') }}</button>
          <button
            v-else
            type="button"
            class="flex min-w-0 items-center gap-1 hover:text-default"
            :class="activeProject === g.project ? 'text-default' : ''"
            :data-project="g.project"
            @click="emit('project', g.project)"
          >
            <UIcon name="i-lucide-folder" class="shrink-0" /><span class="truncate">{{ g.name }}</span>
          </button>
          <!-- spec: brief/client-app.md#отметки-проектов (main repository) -->
          <span v-if="hasNews(agent, g.project)" class="ms-1 size-1.5 shrink-0 rounded-full bg-primary" role="img" :title="t('project.news')" :aria-label="t('project.news')" data-node-news />
          <span v-if="!g.open" class="ms-auto flex shrink-0 items-center gap-1 ps-1" :data-node-summary="g.key">
            <span v-if="g.summary.asks" class="inline-flex text-warning" role="img" :title="t('status.waiting')" :aria-label="t('status.waiting')" data-node-asks><UIcon :name="ASKS_ICON" /></span>
            <UIcon v-else-if="g.summary.working" name="i-lucide-loader-circle" class="animate-spin text-primary" :aria-label="t('status.working')" />
            <span v-if="g.summary.unread > 0" class="rounded bg-primary/20 px-1 text-default" data-node-unread>{{ g.summary.unread >= 99 ? '99+' : g.summary.unread }}</span>
            <span :title="fill('tree.chats', { n: g.summary.chats })">{{ g.summary.chats }}</span>
          </span>
        </h3>
        <template v-if="g.open">
          <ul>
            <li v-for="c in g.chats" :key="c.chat.id">
              <SidebarRow v-bind="rowProps(c)" :class="over === c.chat.id ? 'ring-2 ring-primary' : ''" @pick="pick" @members="emit('members', $event)" />
            </li>
          </ul>
          <template v-if="g.archived.length > 0">
            <!-- the archive of the group: seen as a row of its own, its chats come back by their menu or in the chat -->
            <button type="button" class="mt-1 flex w-full items-center gap-1.5 rounded px-2 py-1 text-xs text-muted hover:bg-elevated/60 hover:text-default" :aria-expanded="g.archiveOpen" :data-archive="g.project ?? 'none'" @click="fold(archiveNodeOf(g.project), !g.archiveOpen)">
              <UIcon :name="g.archiveOpen ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" class="shrink-0" />
              <UIcon name="i-lucide-archive" class="shrink-0" />
              <span>{{ t('archive') }}</span>
              <span class="ms-auto rounded bg-elevated px-1.5 tabular-nums">{{ g.archived.length }}</span>
            </button>
            <ul v-if="g.archiveOpen">
              <li v-for="c in g.archived" :key="c.chat.id">
                <SidebarRow v-bind="rowProps(c)" :class="over === c.chat.id ? 'ring-2 ring-primary' : ''" @pick="pick" @members="emit('members', $event)" />
              </li>
            </ul>
          </template>
        </template>
      </section>
    </div>
    <ChatCreate :open="creating" :projects="projects" :project="activeProject" :busy="busy" @create="create" @cancel="creating = false" />
    <ProjectDeeds :session="session" :creating="newProject" :deleting="deletingProject" @close="newProject = false; deletingProject = null" @created="emit('project', $event)" />
    <ChatAsk :session="session" :chat="deedChat" :deed="deed?.what ?? null" @close="deed = null" />
    <ConfirmDialog
      :open="asking"
      :title="fill('select.deleteTitle', { n: selection.ids.length })"
      :text="question"
      :action="t('action.delete')"
      danger
      @confirm="removeChosen"
      @cancel="asking = false"
    />
  </nav>
</template>
