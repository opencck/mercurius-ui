<script setup lang="ts">
import { computed } from 'vue';
import { runDeed, type Deed } from '../app/chat-deeds.js';
import type { Session } from '../app/session.js';
import { projectName } from '../app/sidebar.js';
import { t } from '../i18n.js';
import type { ChatItem } from '../protocol/index.js';
import ConfirmDialog from './ConfirmDialog.vue';
import { fill } from './words.js';

// The question before a chat is made shared, left or deleted, and the deed after it. Making a chat shared says who
// will read what was written before: it cannot be taken back.
// spec: brief/client-app.md#личный-чат-становится-общим (main repository)
const props = defineProps<{ session: Session; chat: ChatItem | null; deed: Deed | null }>();
const emit = defineEmits<{ close: []; done: [deed: Deed] }>();

const text = computed(() => {
  const c = props.chat;
  if (c === null || props.deed === null) {
    return '';
  }
  return fill({ share: 'confirmShare', leave: 'confirmLeave', delete: 'confirmDelete' }[props.deed], {
    title: c.title, project: c.project === null ? '' : projectName(props.session.agent.value, c.project),
  });
});

async function run(): Promise<void> {
  const { chat, deed } = props;
  emit('close');
  if (chat !== null && deed !== null && await runDeed(props.session, chat.id, deed)) {
    emit('done', deed);
  }
}
</script>

<template>
  <ConfirmDialog
    :open="chat !== null && deed !== null" :title="deed === null ? '' : t('action.' + deed)" :text="text" :action="deed === null ? '' : t('action.' + deed)"
    :danger="deed !== 'share'" @confirm="run" @cancel="emit('close')"
  />
</template>
