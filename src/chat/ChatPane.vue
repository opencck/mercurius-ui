<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import { computed, ref, watch } from 'vue';
import type { Drafts } from '../app/drafts.js';
import type { Images } from '../app/images.js';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import type { ChatMessage, FileRef } from '../protocol/index.js';
import { own, personalChat } from '../state/index.js';
import ChatComposer from './ChatComposer.vue';
import ChatFeed from './ChatFeed.vue';
import ChatHeader from './ChatHeader.vue';
import './words.js';

// One chat on screen: its head, the feed and the input (or why one cannot write here, and the way to join).
// spec: brief/client-app.md#вид-чат-и-вид-консоль (main repository)
const props = defineProps<{
  session: Session;
  chat: string;
  images: Images;
  drafts: Drafts;
  openLink: (url: string) => void;
  download: ((chat: string, file: FileRef) => void) | null;
}>();
const emit = defineEmits<{ sidebar: []; project: [project: number]; members: [chat: string]; gone: [] }>();

const agent = computed(() => props.session.agent.value);
const personal = computed(() => agent.value.member !== null && props.chat === personalChat(agent.value.member.id));
const item = computed(() => own(agent.value.chats, props.chat) ?? null);
const title = computed(() => (personal.value ? t('privateChat') : item.value?.title ?? ''));
const canWrite = computed(() => personal.value || (item.value?.canWrite ?? false));
const group = computed(() => item.value?.kind === 'shared' || item.value?.kind === 'place');
const canJoin = computed(() => item.value?.kind === 'shared' && !item.value.canWrite && item.value.project !== null
  && ['write', 'full', 'own'].includes(own(agent.value.projects, String(item.value.project))?.access ?? ''));
const online = computed(() => agent.value.connection === 'online');

const replyTo = ref<ChatMessage | null>(null);

watch(() => props.chat, (chat, before) => {
  replyTo.value = null;
  if (before !== undefined) {
    props.session.close(before);
  }
  void props.session.open(chat);
}, { immediate: true });
</script>

<template>
  <section class="flex min-h-0 min-w-0 flex-1 flex-col" :data-chat-pane="chat">
    <ChatHeader :session="session" :chat="chat" :item="personal ? null : item" :title="title" @sidebar="emit('sidebar')" @project="emit('project', $event)" @members="emit('members', chat)" @gone="emit('gone')" />
    <p v-if="!online" class="shrink-0 bg-warning/10 px-3 py-1 text-center text-xs text-warning" data-offline>{{ t('offline') }}</p>
    <ChatFeed
      :session="session"
      :chat="chat"
      :group="group"
      :can-write="canWrite"
      :buttons="personal"
      :images="images"
      :open-link="openLink"
      :download="download"
      @reply="replyTo = $event"
    />
    <ChatComposer v-if="canWrite" :session="session" :chat="chat" :item="item" :reply-to="replyTo" :drafts="drafts" @clear-reply="replyTo = null" />
    <div v-else class="flex shrink-0 items-center justify-center gap-3 border-t border-default p-3 text-sm text-muted" data-read-only>
      <span>{{ t('readOnly') }}</span>
      <UButton v-if="canJoin" size="sm" icon="i-lucide-log-in" data-join @click="session.joinChat(chat)">{{ t('action.join') }}</UButton>
    </div>
  </section>
</template>
