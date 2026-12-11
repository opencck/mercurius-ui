<script setup lang="ts">
import USlideover from '@nuxt/ui/components/Slideover.vue';
import { computed, ref, watch } from 'vue';
import { createDrafts, type Drafts } from '../app/drafts.js';
import type { Images } from '../app/images.js';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import type { FileRef } from '../protocol/index.js';
import { own, personalChat } from '../state/index.js';
import ChatMembers from './ChatMembers.vue';
import ChatPane from './ChatPane.vue';
import ChatSidebar from './ChatSidebar.vue';
import ProjectPage from './ProjectPage.vue';
import './words.js';

// The chat view: the sidebar of projects and chats on the left, the open chat or the page of a project on the right.
// On a narrow screen the sidebar slides over from the left. The carrier gives the session, the pictures, the way out
// for links and, if it can, the way to save a file.
// spec: brief/client-app.md#вид-чат-и-вид-консоль (main repository) — вид «чат»
const props = defineProps<{
  session: Session;
  images: Images;
  openLink: (url: string) => void;
  download: ((chat: string, file: FileRef) => void) | null;
  drafts?: Drafts;
}>();

type Shown = { kind: 'chat'; id: string } | { kind: 'project'; id: number } | null;

const agent = computed(() => props.session.agent.value);
const personal = computed(() => (agent.value.member === null ? null : personalChat(agent.value.member.id)));
const drafts = props.drafts ?? createDrafts();
const picked = ref<Shown>(null);
const narrowOpen = ref(false);
const membersOf = ref<string | null>(null);

const shown = computed<Shown>(() => picked.value ?? (personal.value === null ? null : { kind: 'chat', id: personal.value }));
const activeChat = computed(() => (shown.value?.kind === 'chat' ? shown.value.id : null));
const activeProject = computed(() => (shown.value?.kind === 'project' ? shown.value.id : null));
const membersItem = computed(() => (membersOf.value === null ? null : own(agent.value.chats, membersOf.value) ?? null));

function openChat(id: string): void {
  picked.value = { kind: 'chat', id };
  narrowOpen.value = false;
}

function openProject(id: number): void {
  picked.value = { kind: 'project', id };
  narrowOpen.value = false;
}

// a chat that left the list (deleted, left, access taken away) gives way to the private chat
watch(() => agent.value.chats, (chats) => {
  const s = picked.value;
  if (s?.kind === 'chat' && s.id !== personal.value && !Object.hasOwn(chats, s.id) && agent.value.connection === 'online') {
    picked.value = null;
  }
});

watch(() => agent.value.connection === 'online', (online) => {
  if (online) {
    void props.session.refreshProjects();
  }
}, { immediate: true });
</script>

<template>
  <div class="flex min-h-0 min-w-0 flex-1" data-chat-screen>
    <aside class="hidden w-72 shrink-0 border-e border-default lg:block">
      <ChatSidebar :session="session" :active="activeChat" :active-project="activeProject" @open="openChat" @project="openProject" @members="membersOf = $event" />
    </aside>
    <USlideover v-model:open="narrowOpen" side="left" :title="t('chats')" class="lg:hidden" :ui="{ body: 'p-0 sm:p-0' }">
      <template #body>
        <ChatSidebar :session="session" :active="activeChat" :active-project="activeProject" @open="openChat" @project="openProject" @members="membersOf = $event" />
      </template>
    </USlideover>
    <ChatPane
      v-if="shown?.kind === 'chat'"
      :session="session"
      :chat="shown.id"
      :images="images"
      :drafts="drafts"
      :open-link="openLink"
      :download="download"
      @sidebar="narrowOpen = true"
      @project="openProject"
      @members="membersOf = $event"
      @gone="picked = null"
    />
    <ProjectPage v-else-if="shown?.kind === 'project'" :session="session" :project="shown.id" @open="openChat" @sidebar="narrowOpen = true" @members="membersOf = $event" />
    <p v-else class="flex flex-1 items-center justify-center text-sm text-muted">{{ t('state.' + agent.connection) }}</p>
    <ChatMembers v-if="membersItem !== null && membersItem.kind === 'shared'" :open="true" :session="session" :chat="membersItem" @close="membersOf = null" />
  </div>
</template>
