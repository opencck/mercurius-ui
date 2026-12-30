<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, onUnmounted, ref } from 'vue';
import { provideMenu, type MenuSections } from '../app/context-menu.js';
import type { Session } from '../app/session.js';
import { windowItems } from '../app/windows-menu.js';
import type { AppWindow } from '../app/windows.js';
import { t } from '../i18n.js';
import { isOwnPane } from '../panes/panes.js';
import { own } from '../state/index.js';
import './words.js';

// The tabs of the chats open in this window of the chat view, as tabs of an editor: a click opens one, the middle
// button or × closes it, a tab is dragged along the strip to another place, to another window of the app — it moves
// there — or out of every window: a new window opens (the desktop). The menu of a tab: a new window, another window,
// close it or the others.
// spec: brief/client-app.md#окна-приложения (main repository)
const props = defineProps<{
  session: Session;
  win: AppWindow;
  titleOf: (chat: string) => string;
}>();
const emit = defineEmits<{ open: [chat: string]; close: [chat: string] }>();

// a panel of the console (jobs, skills of a context…) is kept with the chats of the window, but it is no chat to show here
const tabs = computed(() => props.win.self.value.chats.filter(c => !isOwnPane(c)));
const active = computed(() => {
  const open = props.win.self.value.active;
  // the console was left on a panel: the chat beside it is the open one here
  return open !== null && isOwnPane(open) ? tabs.value[0] ?? null : open;
});
const over = ref<string | null>(null);
const unread = (chat: string): number => own(props.session.agent.value.chats, chat)?.unread ?? 0;

function menuOf(chat: string): MenuSections {
  return [
    windowItems(props.win, chat, props.titleOf),
    [
      { label: t('tab.close'), icon: 'i-lucide-x', run: () => emit('close', chat) },
      ...(tabs.value.length > 1 ? [{ label: t('tab.closeOthers'), run: () => props.win.update({ chats: [chat], active: chat }) }] : []),
    ],
  ].filter(s => s.length > 0);
}

// each tab offers its own menu to the menu of the right button
const menus = new Map<string, { el: Element; stop: () => void }>();
function bind(el: unknown, chat: string): void {
  const was = menus.get(chat);
  if (was?.el === el) {
    return;
  }
  was?.stop();
  menus.delete(chat);
  if (el instanceof Element) {
    menus.set(chat, { el, stop: provideMenu(el, () => menuOf(chat)) });
  }
}
onUnmounted(() => {
  for (const m of menus.values()) {
    m.stop();
  }
});

function onDragStart(e: DragEvent, chat: string): void {
  props.win.dragStart(e, chat);
  if (e.dataTransfer !== null) {
    e.dataTransfer.effectAllowed = 'move';
  }
}

function onDragOver(e: DragEvent, chat: string | null): void {
  if (!props.win.carriesTab(e.dataTransfer)) {
    return;
  }
  e.preventDefault();
  if (e.dataTransfer !== null) {
    e.dataTransfer.dropEffect = 'move';
  }
  over.value = chat;
}

/** A tab let go on the strip: one of this window takes the place before `before`; one of another window moves here. */
function onDrop(e: DragEvent, before: string | null): void {
  over.value = null;
  if (!props.win.carriesTab(e.dataTransfer)) {
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  const raw = e.dataTransfer?.getData('application/x-mercurius-tab') ?? '';
  let chat: string | null = null;
  try {
    const v = JSON.parse(raw || 'null') as { chat?: unknown } | null;
    chat = typeof v?.chat === 'string' ? v.chat : null;
  } catch {
    chat = null;
  }
  const from = props.win.dropped(e.dataTransfer);
  if (from !== null && isOwnPane(from.chat)) {
    return;
  }
  if (from !== null) {
    props.win.took(from.chat, from.from);
    chat = from.chat;
  }
  if (chat === null || chat === before) {
    return;
  }
  const rest = tabs.value.filter(c => c !== chat);
  const at = before === null ? rest.length : Math.max(0, rest.indexOf(before));
  props.win.update({ chats: [...rest.slice(0, at), chat, ...rest.slice(at)], active: chat });
  emit('open', chat);
}
</script>

<template>
  <div
    v-if="tabs.length > 0"
    class="hidden min-w-0 shrink-0 items-stretch gap-px overflow-x-auto border-b border-default bg-elevated/30 sm:flex"
    role="tablist"
    :aria-label="t('chats')"
    data-chat-tabs
    @dragover="onDragOver($event, null)"
    @dragleave="over = null"
    @drop="onDrop($event, null)"
  >
    <div
      v-for="chat in tabs"
      :key="chat"
      :ref="(el) => bind(el, chat)"
      role="tab"
      :aria-selected="chat === active"
      draggable="true"
      :class="['group flex max-w-56 min-w-0 shrink-0 cursor-pointer items-center gap-1.5 border-e border-default px-3 py-1.5 text-sm select-none',
               chat === active ? 'bg-default text-highlighted' : 'text-muted hover:bg-elevated/60 hover:text-default',
               over === chat ? 'ring-2 ring-inset ring-primary' : '']"
      :data-chat-tab="chat"
      :title="titleOf(chat)"
      @click="emit('open', chat)"
      @auxclick.prevent="($event as MouseEvent).button === 1 && emit('close', chat)"
      @dragstart="onDragStart($event, chat)"
      @dragend="win.dragEnd(chat)"
      @dragover.stop="onDragOver($event, chat)"
      @drop.stop="onDrop($event, chat)"
    >
      <span class="truncate">{{ titleOf(chat) }}</span>
      <span v-if="unread(chat) > 0 && chat !== active" class="size-1.5 shrink-0 rounded-full bg-primary" data-tab-unread />
      <button
        type="button"
        class="ms-0.5 shrink-0 rounded p-0.5 opacity-60 hover:bg-accented hover:opacity-100 focus-visible:opacity-100"
        :aria-label="t('tab.close')"
        :data-chat-tab-close="chat"
        @click.stop="emit('close', chat)"
      >
        <UIcon name="i-lucide-x" class="size-3.5" />
      </button>
    </div>
  </div>
</template>
