<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UDropdownMenu from '@nuxt/ui/components/DropdownMenu.vue';
import { computed, ref } from 'vue';
import { DEED_ICONS, deedsOf, mayManage, type Deed } from '../app/chat-deeds.js';
import type { Session } from '../app/session.js';
import type { ChatItem } from '../protocol/index.js';
import { t } from '../i18n.js';
import ChatAsk from './ChatAsk.vue';
import PromptDialog from './PromptDialog.vue';
import './words.js';

// The menu of one chat: pin, rename, archive, mention only, members, share, leave, delete — what fits the kind of the
// chat and what the member may do with it. Sharing, leaving and deleting ask first.
// spec: brief/client-app.md#чаты-клиентского-приложения (main repository)
const props = defineProps<{ session: Session; chat: ChatItem; size?: 'xs' | 'sm' }>();
const emit = defineEmits<{ members: []; gone: [] }>();

const asking = ref<'rename' | Deed | null>(null);
const deed = computed(() => (asking.value === 'rename' ? null : asking.value));

const items = computed(() => {
  const c = props.chat;
  const s = props.session;
  const manages = mayManage(c);
  const first = [
    ...(s.has('marks') ? [{ label: t(c.pinned ? 'action.unpin' : 'action.pin'), icon: c.pinned ? 'i-lucide-pin-off' : 'i-lucide-pin', onSelect: () => void s.pinChat(c.id, !c.pinned) }] : []),
    ...(manages ? [{ label: t('action.rename'), icon: 'i-lucide-pencil', onSelect: () => { asking.value = 'rename'; } }] : []),
    ...(c.kind === 'shared' ? [{ label: t('action.members'), icon: 'i-lucide-users', onSelect: () => emit('members') }] : []),
    ...(c.kind === 'shared' && manages ? [{ label: t('action.mentionOnly'), icon: 'i-lucide-at-sign', type: 'checkbox' as const, checked: c.mentionOnly, onUpdateChecked: (on: boolean) => void s.setMentionOnly(c.id, on) }] : []),
    // spec: brief/channels.md#зеркало-места (main repository) — a shared chat of a project apart or in its mirror
    ...(c.kind === 'shared' && c.project !== null && manages && s.has('mirror') && c.mirror !== undefined
      ? [{ label: t('action.mirror'), icon: 'i-lucide-repeat', type: 'checkbox' as const, checked: c.mirror, onUpdateChecked: (on: boolean) => void s.setMirror(c.id, on) }] : []),
  ];
  const last = [
    ...(manages ? [{ label: t(c.archived ? 'action.unarchive' : 'action.archive'), icon: 'i-lucide-archive', onSelect: () => void s.archiveChat(c.id, !c.archived) }] : []),
    ...deedsOf(s, c).map(d => ({ label: t('action.' + d), icon: DEED_ICONS[d], ...(d === 'delete' ? { color: 'error' as const } : {}), onSelect: () => { asking.value = d; } })),
  ];
  return [first, last].filter(g => g.length > 0);
});

async function rename(title: string): Promise<void> {
  asking.value = null;
  await props.session.renameChat(props.chat.id, title);
}

function done(d: Deed): void {
  if (d !== 'share') {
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
    <ChatAsk :session="session" :chat="chat" :deed="deed" @close="asking = null" @done="done" />
  </span>
</template>
