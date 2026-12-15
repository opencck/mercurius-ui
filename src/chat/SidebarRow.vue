<script setup lang="ts">
import UBadge from '@nuxt/ui/components/Badge.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { ref } from 'vue';
import { useMenu, type MenuSections } from '../app/context-menu.js';
import type { Session } from '../app/session.js';
import type { ChatMark, SidebarChat } from '../app/sidebar.js';
import InlineTitle from '../components/InlineTitle.vue';
import { t } from '../i18n.js';
import ChatActions from './ChatActions.vue';
import './words.js';

// One chat in the sidebar: the mark of its kind, the title, a running turn, unread messages and its menu. A click with
// Ctrl, Cmd or Shift chooses the row instead of opening it; the list decides. A double click on a chat of the app edits
// its title in place; a place of a messenger keeps the name the messenger gives it.
const props = withDefaults(defineProps<{ session: Session; item: SidebarChat; active: boolean; selected?: boolean; menu?: (() => MenuSections) | undefined }>(), { selected: false, menu: undefined });
const emit = defineEmits<{ members: [chat: string]; pick: [chat: string, e: MouseEvent] }>();

/** the longest title the server keeps */
const MAX_TITLE = 120;
const editing = ref(false);

function startEdit(e: MouseEvent): void {
  if (props.item.chat.kind !== 'place' && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    editing.value = true;
  }
}

async function rename(title: string): Promise<void> {
  editing.value = false;
  await props.session.renameChat(props.item.chat.id, title);
}

const root = ref<HTMLElement | null>(null);
// the right button: open, rename in place, and what the list adds (archive, delete — of the chosen chats too)
useMenu(root, () => [
  [
    { label: t('menu.open'), icon: 'i-lucide-message-square', run: () => emit('pick', props.item.chat.id, new MouseEvent('click')) },
    ...(props.item.chat.kind === 'place' ? [] : [{ label: t('action.rename'), icon: 'i-lucide-pencil', run: () => { editing.value = true; } }]),
  ],
  ...(props.menu?.() ?? []),
]);

/** The menu of the row (the right button) asks for the same edit. */
defineExpose({ edit: () => {
  if (props.item.chat.kind !== 'place') {
    editing.value = true;
  }
} });

const ICONS: Record<ChatMark, string> = {
  personal: 'i-lucide-bot',
  private: 'i-lucide-message-circle',
  shared: 'i-lucide-users',
  telegram: 'i-lucide-send',
  slack: 'i-lucide-slack',
  place: 'i-lucide-hash',
};
</script>

<template>
  <div
    ref="root"
    class="group flex items-center rounded"
    :class="[selected ? 'bg-primary/15 ring-1 ring-primary/40' : active ? 'bg-elevated font-medium' : 'hover:bg-elevated/60', item.chat.archived ? 'opacity-60' : '']"
    :aria-selected="selected"
    :data-selected="selected ? '' : undefined"
  >
    <div v-if="editing" class="flex min-w-0 flex-1 items-center gap-2 px-2 py-1" :data-chat-editing="item.chat.id">
      <UIcon :name="ICONS[item.mark]" class="shrink-0" />
      <InlineTitle :value="item.chat.title" :max="MAX_TITLE" @save="rename" @cancel="editing = false" />
    </div>
    <button
      v-else
      type="button"
      class="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-start text-sm"
      :data-chat="item.chat.id"
      :aria-current="active ? 'page' : undefined"
      @click="emit('pick', item.chat.id, $event)"
      @dblclick="startEdit"
    >
      <UIcon :name="ICONS[item.mark]" class="shrink-0" :aria-label="t('kind.' + item.mark)" />
      <span class="truncate">{{ item.chat.title }}</span>
      <UIcon v-if="item.working" name="i-lucide-loader-circle" class="shrink-0 animate-spin text-primary" :aria-label="t('status.working')" />
      <UBadge v-if="item.chat.unread > 0" size="sm" class="ms-auto shrink-0" data-unread>{{ item.chat.unread >= 99 ? '99+' : item.chat.unread }}</UBadge>
    </button>
    <ChatActions :session="session" :chat="item.chat" @members="emit('members', item.chat.id)" />
  </div>
</template>
