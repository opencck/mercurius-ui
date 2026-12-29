<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import { computed, onUnmounted, ref, watch } from 'vue';
import { mayManage, mayPress } from '../app/chat-deeds.js';
import type { Drafts } from '../app/drafts.js';
import { useFileDrop } from '../app/drop.js';
import { useTextDrop } from '../app/text-drop.js';
import type { Images } from '../app/images.js';
import type { Session } from '../app/session.js';
import type { Viewer } from '../app/viewer.js';
import { t } from '../i18n.js';
import type { ChatMessage, FileRef } from '../protocol/index.js';
import { own, personalChat } from '../state/index.js';
import ChatComposer from './ChatComposer.vue';
import ChatFeed from './ChatFeed.vue';
import ChatHeader from './ChatHeader.vue';
import './words.js';

// One chat on screen: its head, the feed and the input (or why one cannot write here, and the way to join).
// spec: brief/client-app.md#вид-чат (main repository)
const props = defineProps<{
  session: Session;
  chat: string;
  images: Images;
  viewer: Viewer;
  drafts: Drafts;
  openLink: (url: string) => void;
  download: ((chat: string, file: FileRef) => void) | null;
}>();
const emit = defineEmits<{ files: [context: string]; sidebar: []; project: [project: number]; members: [chat: string]; gone: [] }>();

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
const quote = ref<string | null>(null);
function reply(m: ChatMessage, piece?: string): void {
  replyTo.value = m;
  quote.value = piece ?? null;
}
const composer = ref<InstanceType<typeof ChatComposer> | null>(null);
// files dropped on the feed go into the input as well: the whole right side is one zone
const drop = useFileDrop({ chat: () => props.chat, enabled: () => canWrite.value && props.session.canAttach && composer.value !== null, onFiles: (files) => {
  composer.value?.take(files);
} });
onUnmounted(() => drop.stop());
// text dragged onto the chat goes into its input, as onto a console
// spec: brief/client-app.md#вид-консоль (main repository) — перетаскивание текста в поле ввода
const pane = ref<HTMLElement | null>(null);
const textDrop = useTextDrop({
  enabled: () => canWrite.value && composer.value !== null,
  input: () => pane.value?.querySelector('[data-composer] textarea[data-input]') ?? null,
  onText: (dropped) => {
    composer.value?.put(dropped);
  },
});
function onDragOver(e: DragEvent): void {
  if (!textDrop.on.dragover(e)) {
    drop.on.dragover(e);
  }
}
function onDrop(e: DragEvent): void {
  if (!textDrop.on.drop(e)) {
    drop.on.drop(e);
  }
}

/** files dropped on the row of this chat in the list */
defineExpose({ take: (files: File[]): void => {
  composer.value?.take(files);
} });

watch(() => props.chat, (chat, before) => {
  replyTo.value = null;
  quote.value = null;
  if (before !== undefined) {
    props.session.close(before);
  }
  void props.session.open(chat);
}, { immediate: true });
</script>

<template>
  <section
    ref="pane"
    class="relative flex min-h-0 min-w-0 flex-1 flex-col"
    :data-chat-pane="chat"
    @dragenter="drop.on.dragenter"
    @dragover="onDragOver"
    @dragleave="drop.on.dragleave"
    @drop="onDrop"
  >
    <div v-if="drop.dragging.value" class="pointer-events-none absolute inset-1 z-30 flex items-center justify-center rounded border-2 border-dashed border-primary bg-default/80 text-sm" data-drop-zone>{{ t('dropHere') }}</div>
    <ChatHeader :session="session" :chat="chat" :item="personal ? null : item" :title="title" @sidebar="emit('sidebar')" @project="emit('project', $event)" @members="emit('members', chat)" @files="emit('files', $event)" @gone="emit('gone')" />
    <p v-if="!online" class="shrink-0 bg-warning/10 px-3 py-1 text-center text-xs text-warning" data-offline>{{ t('offline') }}</p>
    <!-- spec: brief/client-app.md#архив-чатов (main repository) — an archived chat says so and is brought back here -->
    <p v-if="item?.archived === true" class="flex shrink-0 flex-wrap items-center justify-center gap-2 bg-elevated/60 px-3 py-1 text-xs text-muted" data-archived>
      <span>{{ t('chat.archived') }}</span>
      <UButton v-if="mayManage(item)" size="xs" variant="soft" icon="i-lucide-archive-restore" :disabled="!online" data-unarchive @click="session.archiveChat(chat, false)">{{ t('action.unarchive') }}</UButton>
    </p>
    <ChatFeed
      :session="session"
      :chat="chat"
      :group="group"
      :can-write="canWrite"
      :buttons="mayPress(session, item, personal)"
      :images="images"
      :viewer="viewer"
      :open-link="openLink"
      :download="download"
      @reply="reply"
      @recall="composer?.recall($event)"
    />
    <ChatComposer v-if="canWrite" ref="composer" :session="session" :chat="chat" :item="item" :reply-to="replyTo" :quote="quote" :drafts="drafts" @clear-reply="replyTo = null; quote = null" />
    <div v-else class="flex shrink-0 items-center justify-center gap-3 border-t border-default p-3 text-sm text-muted" data-read-only>
      <span>{{ t('readOnly') }}</span>
      <UButton v-if="canJoin" size="sm" icon="i-lucide-log-in" data-join @click="session.joinChat(chat)">{{ t('action.join') }}</UButton>
    </div>
  </section>
</template>
