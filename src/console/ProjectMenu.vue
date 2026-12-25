<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import UPopover from '@nuxt/ui/components/Popover.vue';
import { computed, ref } from 'vue';
import type { Session } from '../app/session.js';
import { activityOf, ASKS_ICON, elsewhere, mayCreateProject, mayDeleteProject, projectName } from '../app/sidebar.js';
import ProjectDeeds from '../chat/ProjectDeeds.vue';
import PickList from '../components/PickList.vue';
import { t } from '../i18n.js';
import './words.js';

// The project of the console view: "without a project" first, then the projects by name, and a search by parts of the
// name. Each project tells what goes on in it: a turn that works or waits for a decision, the unread, and a dot where
// something ended while nobody looked; the closed menu tells the same of the other projects together. Under the list —
// a new project, and deleting the one shown.
// spec: brief/client-app.md#вид-консоль (main repository) — меню проектов
// spec: brief/client-app.md#отметки-проектов (main repository)
const props = defineProps<{
  session: Session;
  project: number | null;
  /** the window belongs to this project: its name alone, nothing to choose */
  fixed?: boolean;
}>();
const emit = defineEmits<{ pick: [project: number | null] }>();

const NONE = 'none';
const open = ref(false);
const agent = computed(() => props.session.agent.value);
const activity = computed(() => activityOf(agent.value));
const signs = (project: number | null) => {
  const a = activity.value.get(project);
  // the number of the unread tells of news by itself
  return a === undefined ? {} : { unread: a.unread, working: a.working, asks: a.asks, ...(a.news && a.unread === 0 ? { dot: true } : {}) };
};
const sections = computed(() => [{ items: [
  { id: NONE, label: t('console.noProject'), icon: 'i-lucide-user', ...signs(null) },
  ...Object.values(agent.value.projects).sort((a, b) => a.name.localeCompare(b.name))
    .map(p => ({ id: String(p.id), label: p.name, icon: 'i-lucide-folder', ...signs(p.id) })),
] }]);
const others = computed(() => elsewhere(activity.value, props.project));
const othersHint = computed(() => [
  ...(others.value.asks ? [t('status.waiting')] : []), ...(others.value.working ? [t('status.working')] : []), ...(others.value.news ? [t('project.news')] : []),
].join(', '));
const mayCreate = computed(() => agent.value.connection === 'online' && mayCreateProject(agent.value));
const mayDelete = computed(() => agent.value.connection === 'online' && props.project !== null && mayDeleteProject(agent.value, props.project));
const creating = ref(false);
const deleting = ref<number | null>(null);
const name = computed(() => (props.project === null ? t('console.noProject') : projectName(agent.value, props.project)));

function pick(id: string): void {
  open.value = false;
  emit('pick', id === NONE ? null : Number(id));
}

function ask(what: 'create' | 'delete'): void {
  open.value = false;
  creating.value = what === 'create';
  deleting.value = what === 'delete' ? props.project : null;
}

function closeDeeds(): void {
  creating.value = false;
  deleting.value = null;
}
</script>

<template>
  <span v-if="fixed" class="flex max-w-48 min-w-0 items-center gap-1.5 px-1 text-sm text-muted" :title="t('console.project') + ': ' + name" data-console-project-name>
    <UIcon :name="project === null ? 'i-lucide-user' : 'i-lucide-folder'" class="size-4 shrink-0" />
    <span class="truncate">{{ name }}</span>
  </span>
  <UPopover v-else v-model:open="open" :content="{ align: 'start', sideOffset: 4, collisionPadding: 8 }">
    <UButton
      size="sm" color="neutral" variant="outline" :icon="project === null ? 'i-lucide-user' : 'i-lucide-folder'" trailing-icon="i-lucide-chevron-down"
      class="max-w-48 min-w-0" :title="t('console.project') + ': ' + name" :aria-label="t('console.project') + ': ' + name" data-console-project
    >
      <span class="truncate">{{ name }}</span>
      <span v-if="othersHint !== ''" class="inline-flex shrink-0 items-center gap-1" role="img" :title="t('project.others') + ': ' + othersHint" :aria-label="t('project.others') + ': ' + othersHint" data-projects-elsewhere>
        <UIcon v-if="others.asks" :name="ASKS_ICON" class="text-warning" data-elsewhere-asks />
        <UIcon v-else-if="others.working" name="i-lucide-loader-circle" class="animate-spin text-primary" data-elsewhere-working />
        <span v-if="others.news" class="size-1.5 rounded-full bg-primary" data-elsewhere-news />
      </span>
    </UButton>
    <template #content>
      <PickList name="project" :sections="sections" :current="project === null ? NONE : String(project)" :placeholder="t('console.findProject')" :dot-hint="t('project.news')" @pick="pick" />
      <div v-if="mayCreate || mayDelete" class="border-t border-default p-1 text-xs">
        <button v-if="mayCreate" type="button" class="flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-default hover:bg-elevated" data-project-new @click="ask('create')">
          <UIcon name="i-lucide-folder-plus" class="shrink-0" />{{ t('project.new') }}
        </button>
        <button v-if="mayDelete" type="button" class="flex w-full min-w-0 items-center gap-1.5 rounded px-1.5 py-1 text-left text-error hover:bg-elevated" data-project-delete @click="ask('delete')">
          <UIcon name="i-lucide-trash-2" class="shrink-0" /><span class="truncate">{{ t('project.delete') }}: {{ name }}</span>
        </button>
      </div>
    </template>
  </UPopover>
  <ProjectDeeds v-if="!fixed" :session="session" :creating="creating" :deleting="deleting" @close="closeDeeds" @created="emit('pick', $event)" @deleted="emit('pick', null)" />
</template>
