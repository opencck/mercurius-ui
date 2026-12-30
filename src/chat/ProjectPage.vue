<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, ref, watch } from 'vue';
import type { Session } from '../app/session.js';
import { mayDeleteProject, sidebarOf } from '../app/sidebar.js';
import { t } from '../i18n.js';
import type { ProjectFiles, ProjectInfo } from '../protocol/index.js';
import { own } from '../state/index.js';
import ExplorerSide from '../files/ExplorerSide.vue';
import ProjectDeeds from './ProjectDeeds.vue';
import SidebarRow from './SidebarRow.vue';
import './words.js';

// The page of a project: its goal, owner and members, its chats, and the files of its folder one level at a time.
// Settings, skills and MCP of the project are the section of management, not this page.
// spec: brief/client-app.md#вид-чат (main repository) — страница проекта
const props = defineProps<{ session: Session; project: number }>();
const emit = defineEmits<{ open: [chat: string]; sidebar: []; members: [chat: string]; file: [pane: string, stay: boolean] }>();

const agent = computed(() => props.session.agent.value);
const known = computed(() => own(agent.value.projects, String(props.project)) ?? null);
const info = ref<ProjectInfo | null>(null);
const files = ref<ProjectFiles | null>(null);
const path = ref('');
const loading = ref(false);
const deleting = ref<number | null>(null);
const chats = computed(() => sidebarOf(agent.value).groups.find(g => g.project === props.project) ?? null);
const name = computed(() => info.value?.name ?? known.value?.name ?? '#' + String(props.project));
const goal = computed(() => info.value?.goal ?? known.value?.goal ?? '');

/** the tree of the files; an older server gives one level of names */
const explorer = computed(() => agent.value.features.includes('explorer'));
async function loadFiles(): Promise<void> {
  if (explorer.value) {
    return;
  }
  const [project, at] = [props.project, path.value];
  const got = await props.session.projectFiles(project, at);
  if (project === props.project && at === path.value) {
    files.value = got;
  }
}

watch([() => props.project, () => agent.value.connection === 'online'], async () => {
  const project = props.project;
  loading.value = true;
  path.value = '';
  files.value = null;
  info.value = null;
  const got = await props.session.project(project);
  if (project !== props.project) {
    return;
  }
  info.value = got;
  loading.value = false;
  await loadFiles();
}, { immediate: true });

function enter(dir: string): void {
  path.value = path.value === '' ? dir : `${path.value}/${dir}`;
  void loadFiles();
}

function up(): void {
  path.value = path.value.split('/').slice(0, -1).join('/');
  void loadFiles();
}

const size = (n: number): string => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
</script>

<template>
  <section class="flex min-h-0 min-w-0 flex-1 flex-col" :data-project-page="project">
    <header class="flex shrink-0 items-center gap-2 border-b border-default px-3 py-2">
      <UButton class="lg:hidden" size="sm" color="neutral" variant="ghost" icon="i-lucide-panel-left" :aria-label="t('openChats')" @click="emit('sidebar')" />
      <UIcon name="i-lucide-folder" class="shrink-0" />
      <h2 class="truncate font-medium">{{ name }}</h2>
      <span v-if="known !== null" class="text-xs text-muted">{{ t('access.' + known.access) }}</span>
      <UButton v-if="mayDeleteProject(agent, project)" class="ms-auto shrink-0" size="sm" color="error" variant="ghost" icon="i-lucide-trash-2" :disabled="agent.connection !== 'online'" :title="t('project.delete')" :aria-label="t('project.delete')" data-project-delete @click="deleting = project" />
    </header>
    <ProjectDeeds :session="session" :creating="false" :deleting="deleting" @close="deleting = null" />
    <div class="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
      <div class="mx-auto max-w-3xl space-y-6">
        <section>
          <h3 class="mb-1 text-xs text-dimmed">{{ t('goal') }}</h3>
          <p class="whitespace-pre-wrap break-words text-sm" data-project-goal>{{ goal === '' ? t('noGoal') : goal }}</p>
        </section>

        <section v-if="info !== null">
          <h3 class="mb-1 text-xs text-dimmed">{{ t('members') }}</h3>
          <ul class="space-y-1 text-sm" data-project-members>
            <li v-if="info.owner !== null" class="flex items-center gap-2"><span class="truncate">{{ info.owner.name }}</span><span class="text-xs text-muted">{{ t('owner') }}</span></li>
            <li v-for="m in info.members.filter(x => x.id !== info!.owner?.id)" :key="m.id" class="flex items-center gap-2">
              <span class="truncate">{{ m.name }}</span><span class="text-xs text-muted">{{ t('access.' + m.level) }}</span>
            </li>
          </ul>
        </section>
        <p v-else-if="!loading" class="text-sm text-muted">{{ t('unavailable') }}</p>

        <section>
          <h3 class="mb-1 text-xs text-dimmed">{{ t('chats') }}</h3>
          <ul v-if="chats !== null && chats.chats.length + chats.archived.length > 0">
            <li v-for="c in [...chats.chats, ...chats.archived]" :key="c.chat.id">
              <SidebarRow :session="session" :item="c" :active="false" @pick="(chat: string) => emit('open', chat)" @members="emit('members', $event)" />
            </li>
          </ul>
          <p v-else class="text-sm text-muted">{{ t('noChats') }}</p>
        </section>

        <section v-if="explorer" data-project-explorer>
          <h3 class="mb-1 text-xs text-dimmed">{{ t('files') }}</h3>
          <ExplorerSide class="h-96 rounded border border-default" :session="session" :context="'project:' + project" @open="(pane, how) => emit('file', pane, how !== 'preview')" />
        </section>
        <section v-else data-project-files>
          <h3 class="mb-1 flex items-center gap-2 text-xs text-dimmed">
            {{ t('files') }}<span v-if="path !== ''" class="font-mono">/{{ path }}</span>
            <UButton v-if="path !== ''" size="xs" variant="ghost" icon="i-lucide-arrow-up" data-files-up @click="up">{{ t('up') }}</UButton>
          </h3>
          <p v-if="files === null" class="text-sm text-muted">{{ loading ? t('loading') : t('unavailable') }}</p>
          <p v-else-if="files.items.length === 0" class="text-sm text-muted">{{ t('noFiles') }}</p>
          <ul v-else class="divide-y divide-default text-sm">
            <li v-for="f in files.items" :key="f.name" class="flex items-center gap-2 py-1">
              <UIcon :name="f.dir ? 'i-lucide-folder' : 'i-lucide-file'" class="shrink-0" />
              <button v-if="f.dir" type="button" class="min-w-0 flex-1 truncate text-start hover:underline" :data-dir="f.name" @click="enter(f.name)">{{ f.name }}</button>
              <span v-else class="min-w-0 flex-1 truncate">{{ f.name }}</span>
              <span v-if="!f.dir" class="shrink-0 text-xs text-muted">{{ size(f.size) }}</span>
            </li>
          </ul>
        </section>
      </div>
    </div>
  </section>
</template>
