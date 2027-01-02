<script setup lang="ts">
import UBadge from '@nuxt/ui/components/Badge.vue';
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed } from 'vue';
import { useChatInfo } from '../app/feed.js';
import type { Session } from '../app/session.js';
import { markOf, projectName } from '../app/sidebar.js';
import { spendText } from '../console/steps.js';
import { t } from '../i18n.js';
import type { ChatItem } from '../protocol/index.js';
import { emptyConversation, own, turnGoing, turnStatus } from '../state/index.js';
import ChatActions from './ChatActions.vue';
import ModelMenu from './ModelMenu.vue';
import '../files/words.js';
import './words.js';

// The head of a chat: its kind, title and project, the state of the turn; the model, the effort and today's spending
// when the agent shows them to this member (`chat.info`); the members of a shared chat and the menu of the chat.
// spec: brief/client-app.md#вид-чат (main repository) — шапка чата
const props = defineProps<{ session: Session; chat: string; item: ChatItem | null; title: string }>();
const emit = defineEmits<{ sidebar: []; project: [project: number]; members: []; gone: []; files: [context: string] }>();

const agent = computed(() => props.session.agent.value);
const conversation = computed(() => own(agent.value.conversations, props.chat) ?? emptyConversation(props.chat));
const status = computed(() => turnStatus(conversation.value));
const mark = computed(() => (props.item === null ? 'personal' : markOf(props.item)));
const { info, reload: reloadInfo } = useChatInfo(props.session, () => props.chat, () => turnGoing(conversation.value));
const project = computed(() => props.item?.project ?? info.value?.project ?? null);
// spec: brief/client-app.md#панель-файлов (main repository) — the files of the project of the chat, else one's own
const filesOf = computed(() => (!agent.value.features.includes('explorer') || agent.value.member === null ? null
  : project.value !== null ? 'project:' + String(project.value) : 'member:' + String(agent.value.member.id)));
// under "Auto" the model and the effort shown are the ones of the role, with the mark of "Auto" in place of the word
const model = computed(() => info.value?.model ?? null);
const effort = computed(() => info.value?.effort ?? null);
const autoModel = computed(() => info.value?.choice?.model === null);
const autoEffort = computed(() => info.value?.choice?.effort === null);
const details = computed(() => [
  info.value?.spend !== undefined ? (info.value.spend !== null && spendText(info.value.spend.usd) !== '' ? `${t('spend')}: ${spendText(info.value.spend.usd)}` : null)
    : info.value?.usage === null || info.value?.usage === undefined ? null : `${t('usage')}: ${info.value.usage}`,
].filter((x): x is string => x !== null));

</script>

<template>
  <header class="flex shrink-0 items-center gap-2 border-b border-default px-3 py-2" data-chat-header>
    <UButton class="lg:hidden" size="sm" color="neutral" variant="ghost" icon="i-lucide-panel-left" :aria-label="t('openChats')" data-open-sidebar @click="emit('sidebar')" />
    <div class="min-w-0 flex-1">
      <div class="flex items-center gap-2">
        <span class="min-w-0 truncate font-medium" data-chat-title>{{ title }}</span>
        <UBadge v-if="item !== null" size="sm" variant="subtle" color="neutral" class="shrink-0" data-chat-kind>{{ t('kind.' + mark) }}</UBadge>
        <UBadge v-if="status !== 'idle'" size="sm" variant="subtle" :color="status === 'working' ? 'primary' : 'warning'" class="shrink-0" data-chat-status>
          <UIcon v-if="status === 'working'" name="i-lucide-loader-circle" class="animate-spin" />{{ t('status.' + status) }}
        </UBadge>
        <UBadge v-if="item?.mentionOnly" size="sm" variant="subtle" color="neutral" icon="i-lucide-at-sign" class="shrink-0" :title="t('mentionOnlyOn')" />
      </div>
      <p class="flex min-w-0 items-center gap-2 text-xs text-muted">
        <button v-if="project !== null" type="button" class="inline-flex min-w-0 items-center gap-1 hover:text-default" data-chat-project @click="emit('project', project)">
          <UIcon name="i-lucide-folder" class="shrink-0" /><span class="truncate">{{ projectName(agent, project) }}</span>
        </button>
        <span v-if="model !== null" class="inline-flex min-w-0 truncate" data-chat-detail>
          <ModelMenu :session="session" :chat="chat" :info="info" @changed="reloadInfo">
            <UIcon v-if="autoModel" name="i-lucide-sparkles" class="shrink-0" :aria-label="t('model.auto')" :title="t('model.auto')" data-auto /><span class="truncate" :title="t('model') + ': ' + model">{{ model }}</span>
          </ModelMenu>
        </span>
        <span v-if="effort !== null" class="inline-flex min-w-0 shrink-0 items-center gap-1" data-chat-detail>
          {{ t('effort') }}: <UIcon v-if="autoEffort" name="i-lucide-sparkles" class="shrink-0" :aria-label="t('model.auto')" :title="t('model.auto')" data-auto />{{ effort }}
        </span>
        <span v-for="d in details" :key="d" class="min-w-0 truncate" data-chat-detail>{{ d }}</span>
      </p>
    </div>
    <UButton v-if="filesOf !== null" size="sm" color="neutral" variant="ghost" icon="i-lucide-folder-tree" :aria-label="t('files.title')" :title="t('files.title')" data-chat-files @click="emit('files', filesOf)" />
    <UButton v-if="item?.kind === 'shared'" size="sm" color="neutral" variant="ghost" icon="i-lucide-users" :aria-label="t('members')" data-members @click="emit('members')" />
    <ChatActions v-if="item !== null" :session="session" :chat="item" size="sm" @members="emit('members')" @gone="emit('gone')" />
  </header>
</template>
