<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import UPopover from '@nuxt/ui/components/Popover.vue';
import { computed, ref } from 'vue';
import type { Session } from '../app/session.js';
import { projectName } from '../app/sidebar.js';
import PickList from '../components/PickList.vue';
import { t } from '../i18n.js';
import './words.js';

// The project of the console view: "without a project" first, then the projects by name, each with its unread, and a
// search by parts of the name.
// spec: brief/client-app.md#вид-консоль (main repository) — меню проектов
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
const sections = computed(() => {
  const unread = new Map<number | null, number>();
  for (const c of Object.values(agent.value.chats)) {
    if (!c.archived) {
      unread.set(c.project, (unread.get(c.project) ?? 0) + c.unread);
    }
  }
  return [{ items: [
    { id: NONE, label: t('console.noProject'), icon: 'i-lucide-user', unread: unread.get(null) ?? 0 },
    ...Object.values(agent.value.projects).sort((a, b) => a.name.localeCompare(b.name))
      .map(p => ({ id: String(p.id), label: p.name, icon: 'i-lucide-folder', unread: unread.get(p.id) ?? 0 })),
  ] }];
});
const name = computed(() => (props.project === null ? t('console.noProject') : projectName(agent.value, props.project)));

function pick(id: string): void {
  open.value = false;
  emit('pick', id === NONE ? null : Number(id));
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
    </UButton>
    <template #content>
      <PickList name="project" :sections="sections" :current="project === null ? NONE : String(project)" :placeholder="t('console.findProject')" @pick="pick" />
    </template>
  </UPopover>
</template>
