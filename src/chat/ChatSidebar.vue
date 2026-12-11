<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import UInput from '@nuxt/ui/components/Input.vue';
import { computed, ref } from 'vue';
import type { Session } from '../app/session.js';
import { sidebarOf } from '../app/sidebar.js';
import { t } from '../i18n.js';
import { personalChat } from '../state/index.js';
import ChatCreate from './ChatCreate.vue';
import SidebarRow from './SidebarRow.vue';
import './words.js';

// The left side of the chat view: the private chat with the agent, search, a new chat, the pinned chats, then chats
// without a project and each project with its chats; archived ones folded at the end of their group.
// spec: brief/client-app.md#вид-чат-и-вид-консоль (main repository) — слева проекты и их чаты
const props = defineProps<{ session: Session; active: string | null; activeProject: number | null }>();
const emit = defineEmits<{ open: [chat: string]; project: [project: number]; members: [chat: string] }>();

const query = ref('');
const creating = ref(false);
const busy = ref(false);
const unfolded = ref(new Set<string>());

const agent = computed(() => props.session.agent.value);
const view = computed(() => sidebarOf(agent.value, query.value));
const personal = computed(() => (agent.value.member === null ? null : personalChat(agent.value.member.id)));
const projects = computed(() => Object.values(agent.value.projects).sort((a, b) => a.name.localeCompare(b.name)));

function fold(key: string): void {
  const next = new Set(unfolded.value);
  if (!next.delete(key)) {
    next.add(key);
  }
  unfolded.value = next;
}

async function create(kind: 'private' | 'shared', title: string, project: number | null): Promise<void> {
  busy.value = true;
  const chat = await props.session.createChat(kind, title, project);
  busy.value = false;
  if (chat !== null) {
    creating.value = false;
    emit('open', chat.id);
  }
}

</script>

<template>
  <nav class="flex h-full min-h-0 flex-col" :aria-label="t('chats')" data-chat-sidebar>
    <div class="space-y-2 border-b border-default p-3">
      <UInput v-model="query" icon="i-lucide-search" :placeholder="t('search')" size="sm" class="w-full" data-chat-search />
      <UButton block size="sm" icon="i-lucide-plus" data-new-chat @click="creating = true">{{ t('newChat') }}</UButton>
    </div>
    <div class="min-h-0 flex-1 space-y-4 overflow-y-auto p-2">
      <button
        v-if="personal !== null"
        type="button"
        class="flex w-full items-center gap-2 rounded px-2 py-1.5 text-start text-sm"
        :class="personal === active ? 'bg-elevated font-medium' : 'hover:bg-elevated/60'"
        data-chat-personal
        @click="emit('open', personal)"
      >
        <UIcon name="i-lucide-bot" class="shrink-0" />
        <span class="truncate">{{ t('privateChat') }}</span>
      </button>

      <p v-if="view.empty && query === ''" class="px-2 text-sm text-muted" data-no-chats>{{ t('noChats') }}</p>
      <p v-else-if="view.pinned.length === 0 && view.groups.length === 0" class="px-2 text-sm text-muted">{{ t('nothingFound') }}</p>

      <section v-if="view.pinned.length > 0" data-pinned>
        <h3 class="mb-1 flex items-center gap-1 px-2 text-xs text-dimmed"><UIcon name="i-lucide-pin" />{{ t('pinned') }}</h3>
        <ul>
          <li v-for="c in view.pinned" :key="c.chat.id">
            <SidebarRow :session="session" :item="c" :active="c.chat.id === active" @open="emit('open', $event)" @members="emit('members', $event)" />
          </li>
        </ul>
      </section>

      <section v-for="g in view.groups" :key="String(g.project)" :data-group="g.project ?? 'none'">
        <h3 class="mb-1 flex items-center gap-1 px-2 text-xs text-dimmed">
          <template v-if="g.project === null">{{ t('noProject') }}</template>
          <button
            v-else
            type="button"
            class="flex min-w-0 items-center gap-1 hover:text-default"
            :class="activeProject === g.project ? 'text-default' : ''"
            :data-project="g.project"
            @click="emit('project', g.project)"
          >
            <UIcon name="i-lucide-folder" class="shrink-0" /><span class="truncate">{{ g.name }}</span>
          </button>
        </h3>
        <ul>
          <li v-for="c in g.chats" :key="c.chat.id">
            <SidebarRow :session="session" :item="c" :active="c.chat.id === active" @open="emit('open', $event)" @members="emit('members', $event)" />
          </li>
        </ul>
        <template v-if="g.archived.length > 0">
          <button type="button" class="mt-1 flex items-center gap-1 px-2 text-xs text-dimmed hover:text-default" :data-archive="g.project ?? 'none'" @click="fold(String(g.project))">
            <UIcon :name="unfolded.has(String(g.project)) ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" />
            {{ t('archive') }} ({{ g.archived.length }})
          </button>
          <ul v-if="unfolded.has(String(g.project)) || query !== ''">
            <li v-for="c in g.archived" :key="c.chat.id">
              <SidebarRow :session="session" :item="c" :active="c.chat.id === active" @open="emit('open', $event)" @members="emit('members', $event)" />
            </li>
          </ul>
        </template>
      </section>
    </div>
    <ChatCreate :open="creating" :projects="projects" :project="activeProject" :busy="busy" @create="create" @cancel="creating = false" />
  </nav>
</template>
