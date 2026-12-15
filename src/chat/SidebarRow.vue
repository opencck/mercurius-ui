<script setup lang="ts">
import UBadge from '@nuxt/ui/components/Badge.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import type { Session } from '../app/session.js';
import type { ChatMark, SidebarChat } from '../app/sidebar.js';
import { t } from '../i18n.js';
import ChatActions from './ChatActions.vue';
import './words.js';

// One chat in the sidebar: the mark of its kind, the title, a running turn, unread messages and its menu. A click with
// Ctrl, Cmd or Shift chooses the row instead of opening it; the list decides.
withDefaults(defineProps<{ session: Session; item: SidebarChat; active: boolean; selected?: boolean }>(), { selected: false });
const emit = defineEmits<{ members: [chat: string]; pick: [chat: string, e: MouseEvent] }>();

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
    class="group flex items-center rounded"
    :class="[selected ? 'bg-primary/15 ring-1 ring-primary/40' : active ? 'bg-elevated font-medium' : 'hover:bg-elevated/60', item.chat.archived ? 'opacity-60' : '']"
    :aria-selected="selected"
    :data-selected="selected ? '' : undefined"
  >
    <button
      type="button"
      class="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-start text-sm"
      :data-chat="item.chat.id"
      :aria-current="active ? 'page' : undefined"
      @click="emit('pick', item.chat.id, $event)"
    >
      <UIcon :name="ICONS[item.mark]" class="shrink-0" :aria-label="t('kind.' + item.mark)" />
      <span class="truncate">{{ item.chat.title }}</span>
      <UIcon v-if="item.working" name="i-lucide-loader-circle" class="shrink-0 animate-spin text-primary" :aria-label="t('status.working')" />
      <UBadge v-if="item.chat.unread > 0" size="sm" class="ms-auto shrink-0" data-unread>{{ item.chat.unread >= 99 ? '99+' : item.chat.unread }}</UBadge>
    </button>
    <ChatActions :session="session" :chat="item.chat" @members="emit('members', item.chat.id)" />
  </div>
</template>
