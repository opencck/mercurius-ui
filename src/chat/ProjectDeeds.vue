<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import { own } from '../state/index.js';
import ConfirmDialog from './ConfirmDialog.vue';
import PromptDialog from './PromptDialog.vue';
import { fill } from './words.js';

// The two dialogs of the projects, one for every place that offers them: the name of a new project, and the question
// before one is deleted — it says what goes with it. A refusal of the server stays in the dialog, in its words.
// spec: brief/client-app.md#создание-и-удаление-проекта-в-приложении (main repository)
// ref: references/hermes-agent/apps/desktop/src/app/chat/sidebar/projects/project-menu.tsx@e96221fa (Delete… with a ConfirmDialog, the scope is left after it) — here the server also checks the name the person saw
const props = defineProps<{ session: Session; creating: boolean; deleting: number | null }>();
const emit = defineEmits<{ close: []; created: [project: number]; deleted: [project: number] }>();

/** the longest name the server keeps */
const MAX_NAME = 100;
const busy = ref(false);
const error = ref('');
/** the name at the moment of the question: what the person agrees to delete */
const asked = ref('');
watch(() => [props.creating, props.deleting] as const, ([, project]) => {
  error.value = '';
  asked.value = project === null ? '' : own(props.session.agent.value.projects, String(project))?.name ?? '';
}, { immediate: true });
const question = computed(() => fill('project.deleteText', { name: asked.value }));

async function run(what: () => ReturnType<Session['createProject']>): Promise<Awaited<ReturnType<Session['createProject']>> | null> {
  if (busy.value) {
    return null;
  }
  busy.value = true;
  error.value = '';
  const done = await what();
  busy.value = false;
  if ('error' in done || !done.ok) {
    error.value = 'error' in done ? done.error : done.text;
    return null;
  }
  return done;
}

async function create(name: string): Promise<void> {
  const done = await run(() => props.session.createProject(name));
  if (done !== null) {
    emit('close');
    if ('project' in done && done.project !== undefined) {
      emit('created', done.project.id);
    }
  }
}

async function remove(): Promise<void> {
  const project = props.deleting;
  if (project !== null && await run(() => props.session.deleteProject(project, asked.value)) !== null) {
    emit('close');
    emit('deleted', project);
  }
}
</script>

<template>
  <PromptDialog :open="creating" :title="t('project.new')" value="" :max="MAX_NAME" :action="t('create')" :label="t('project.name')" :error="error" :busy="busy" @submit="create" @cancel="emit('close')" />
  <ConfirmDialog :open="deleting !== null" :title="t('project.delete')" :text="question" :action="t('project.delete')" :error="error" :busy="busy" danger @confirm="remove" @cancel="emit('close')" />
</template>
