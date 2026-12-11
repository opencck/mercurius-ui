<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UDropdownMenu from '@nuxt/ui/components/DropdownMenu.vue';
import { computed, ref } from 'vue';
import type { Session } from '../app/session.js';
import type { ChatItem } from '../protocol/index.js';
import { t } from '../i18n.js';
import ConfirmDialog from './ConfirmDialog.vue';
import PromptDialog from './PromptDialog.vue';
import { fill } from './words.js';

// The menu of one chat: pin, rename, archive, mention only, members, leave, delete. What the member may not do the
// server refuses; the menu offers only what fits the kind of the chat. Delete and leave ask first.
// spec: brief/client-app.md#чаты-клиентского-приложения (main repository)
const props = defineProps<{ session: Session; chat: ChatItem; size?: 'xs' | 'sm' }>();
const emit = defineEmits<{ members: []; gone: [] }>();

const asking = ref<'rename' | 'delete' | 'leave' | null>(null);
const app = computed(() => props.chat.kind !== 'place');

const items = computed(() => {
  const c = props.chat;
  const s = props.session;
  const first = [
    ...(s.has('marks') ? [{ label: t(c.pinned ? 'action.unpin' : 'action.pin'), icon: c.pinned ? 'i-lucide-pin-off' : 'i-lucide-pin', onSelect: () => void s.pinChat(c.id, !c.pinned) }] : []),
    ...(app.value ? [{ label: t('action.rename'), icon: 'i-lucide-pencil', onSelect: () => { asking.value = 'rename'; } }] : []),
    ...(c.kind === 'shared' ? [{ label: t('action.members'), icon: 'i-lucide-users', onSelect: () => emit('members') }] : []),
    ...(c.kind === 'shared' ? [{ label: t('action.mentionOnly'), icon: 'i-lucide-at-sign', type: 'checkbox' as const, checked: c.mentionOnly, onUpdateChecked: (on: boolean) => void s.setMentionOnly(c.id, on) }] : []),
  ];
  const last = [
    ...(app.value ? [{ label: t(c.archived ? 'action.unarchive' : 'action.archive'), icon: 'i-lucide-archive', onSelect: () => void s.archiveChat(c.id, !c.archived) }] : []),
    ...(c.kind === 'shared' ? [{ label: t('action.leave'), icon: 'i-lucide-log-out', onSelect: () => { asking.value = 'leave'; } }] : []),
    ...(app.value ? [{ label: t('action.delete'), icon: 'i-lucide-trash-2', color: 'error' as const, onSelect: () => { asking.value = 'delete'; } }] : []),
  ];
  return [first, last].filter(g => g.length > 0);
});

async function rename(title: string): Promise<void> {
  asking.value = null;
  await props.session.renameChat(props.chat.id, title);
}

async function remove(): Promise<void> {
  const leave = asking.value === 'leave';
  asking.value = null;
  if (await (leave ? props.session.leaveChat(props.chat.id) : props.session.deleteChat(props.chat.id))) {
    emit('gone');
  }
}
</script>

<template>
  <span v-if="items.length > 0" class="contents">
    <UDropdownMenu :items="items" :content="{ align: 'end' }">
      <UButton :size="size ?? 'xs'" color="neutral" variant="ghost" icon="i-lucide-ellipsis" :aria-label="t('action.menu')" data-chat-actions @click.stop />
    </UDropdownMenu>
    <PromptDialog :open="asking === 'rename'" :title="t('action.rename')" :value="chat.title" :max="120" @submit="rename" @cancel="asking = null" />
    <ConfirmDialog
      :open="asking === 'delete' || asking === 'leave'"
      :title="t(asking === 'leave' ? 'action.leave' : 'action.delete')"
      :text="fill(asking === 'leave' ? 'confirmLeave' : 'confirmDelete', { title: chat.title })"
      :action="t(asking === 'leave' ? 'action.leave' : 'action.delete')"
      danger
      @confirm="remove"
      @cancel="asking = null"
    />
  </span>
</template>
