<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import UPopover from '@nuxt/ui/components/Popover.vue';
import { computed, ref, watch } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import type { ChatContexts, ChatInfo } from '../protocol/index.js';
import ContextList from './ContextList.vue';
import { contextIcon } from './context-icon.js';
import './words.js';

// The context the conversation of a private chat works in, as a choice — what /context does by a command. While the
// context is the expected one (the project of the chat, or the member's own for a chat without a project) only its
// mark is shown; another context is named beside the mark. Shown when the server serves `context` and `chat.info`
// told one; the list is asked when the menu opens.
// spec: brief/client-app.md#контекст-беседы-в-клиентском-приложении (main repository)
const props = defineProps<{ session: Session; chat: string; info: ChatInfo | null; /** the id of the context this chat is expected in */ expected: string }>();
const emit = defineEmits<{ changed: [] }>();

const open = ref(false);
const list = ref<ChatContexts | null>(null);
const now = computed(() => (props.session.has('context') ? props.info?.conversationContext ?? null : null));
const current = computed(() => list.value?.current ?? now.value?.id ?? null);

watch(open, async (opened) => {
  if (!opened) {
    return;
  }
  const at = props.chat;
  const got = await props.session.chatContexts(at);
  if (at === props.chat && got !== null) {
    list.value = got;
  }
});
watch(() => props.chat, () => {
  list.value = null;
  open.value = false;
});
// the context changed elsewhere (a command, the agent): the list read before is not the truth any more
watch(() => now.value?.id, () => {
  if (!open.value) {
    list.value = null;
  }
});

async function pick(id: string): Promise<void> {
  if (id === current.value) {
    open.value = false;
    return;
  }
  if (await props.session.setChatContext(props.chat, id)) {
    if (list.value !== null) {
      list.value = { ...list.value, current: id };
    }
    open.value = false;
    emit('changed');
  }
}
</script>

<template>
  <UPopover v-if="now !== null" v-model:open="open" :content="{ align: 'start', sideOffset: 4, collisionPadding: 8 }">
    <button
      type="button" class="inline-flex min-w-0 max-w-40 items-center gap-1 hover:text-default" :class="now.id === expected ? '' : 'text-default'"
      :title="t('context.choose') + ': ' + now.title" :aria-label="t('context.choose') + ': ' + now.title" data-context-select
    >
      <UIcon :name="contextIcon(now.kind)" class="shrink-0" /><span v-if="now.id !== expected" class="truncate">{{ now.title }}</span>
    </button>
    <template #content>
      <ContextList :items="list?.items ?? []" :current="current" @pick="pick" />
    </template>
  </UPopover>
</template>
