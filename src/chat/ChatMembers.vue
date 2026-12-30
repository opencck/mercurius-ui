<script setup lang="ts">
import UBadge from '@nuxt/ui/components/Badge.vue';
import UButton from '@nuxt/ui/components/Button.vue';
import UModal from '@nuxt/ui/components/Modal.vue';
import { computed, ref, watch } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import type { ChatItem, ChatMember, ProjectMember } from '../protocol/index.js';
import './words.js';

// The members of a shared chat and whom of the project's members one may invite. Who may invite whom the server
// decides (the creator, the owner of the project, the owner of the agent); a refusal shows as the session's error.
// spec: brief/client-app.md#чаты-клиентского-приложения (main repository) — общий чат
const props = defineProps<{ open: boolean; session: Session; chat: ChatItem }>();
const emit = defineEmits<{ close: [] }>();

const members = ref<ChatMember[] | null>(null);
const candidates = ref<ProjectMember[]>([]);
const loading = ref(false);
const me = computed(() => props.session.agent.value.member?.id ?? null);
const isMember = computed(() => members.value?.some(m => m.id === me.value) ?? true);

async function load(): Promise<void> {
  const chat = props.chat.id;
  loading.value = true;
  const [inChat, project] = await Promise.all([
    props.session.members(chat),
    props.chat.project === null ? Promise.resolve(null) : props.session.project(props.chat.project),
  ]);
  if (chat !== props.chat.id) {
    return;
  }
  members.value = inChat;
  const ids = new Set((inChat ?? []).map(m => m.id));
  candidates.value = (project?.members ?? []).filter(m => !ids.has(m.id));
  loading.value = false;
}

watch([() => props.open, () => props.chat.id], () => {
  if (props.open) {
    void load();
  }
}, { immediate: true });

async function invite(member: number): Promise<void> {
  if (await props.session.inviteToChat(props.chat.id, member)) {
    await load();
  }
}

async function join(): Promise<void> {
  if (await props.session.joinChat(props.chat.id)) {
    await load();
  }
}
</script>

<template>
  <UModal :open="open" :title="t('members') + ' · ' + chat.title" @update:open="(v: boolean) => { if (!v) emit('close'); }">
    <template #body>
      <div class="space-y-4" data-chat-members>
        <p v-if="loading && members === null" class="text-sm text-muted">{{ t('loading') }}</p>
        <p v-else-if="members === null" class="text-sm text-muted">{{ t('unavailable') }}</p>
        <ul v-else class="space-y-1">
          <li v-for="m in members" :key="m.id" class="flex items-center gap-2 text-sm" data-member>
            <span class="truncate">{{ m.name }}</span>
            <UBadge v-if="m.creator" size="sm" variant="subtle" color="neutral">{{ t('creator') }}</UBadge>
          </li>
          <li v-if="members.length <= 1" class="text-sm text-muted">{{ t('noMembers') }}</li>
        </ul>
        <UButton v-if="members !== null && !isMember" size="sm" icon="i-lucide-log-in" data-join @click="join">{{ t('action.join') }}</UButton>
        <section v-if="candidates.length > 0">
          <h3 class="mb-1 text-xs text-dimmed">{{ t('inviteHint') }}</h3>
          <ul class="space-y-1">
            <li v-for="m in candidates" :key="m.id" class="flex items-center gap-2 text-sm" data-candidate>
              <span class="min-w-0 flex-1 truncate">{{ m.name }}</span>
              <span class="text-xs text-muted">{{ t('access.' + m.level) }}</span>
              <UButton size="xs" variant="soft" icon="i-lucide-user-plus" @click="invite(m.id)">{{ t('invite') }}</UButton>
            </li>
          </ul>
        </section>
      </div>
    </template>
  </UModal>
</template>
