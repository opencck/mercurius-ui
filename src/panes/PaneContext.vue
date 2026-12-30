<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { Session } from '../app/session.js';
import ContextButton from '../chat/ContextButton.vue';
import type { ChatContextItem, JobContext } from '../protocol/index.js';

// The switch of the context of a panel of the console: the same button and list as the context of a conversation.
// The contexts are those of jobs (the member's own, the agent's for its owner, the projects it sees); `only` keeps
// some of them — skills have no personal context.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
const props = withDefaults(defineProps<{ session: Session; context: string; name: string; label: string; only?: (id: string) => boolean }>(), { only: () => true });
const emit = defineEmits<{ context: [context: string] }>();

const contexts = ref<JobContext[]>([]);
onMounted(async () => {
  const got = await props.session.jobContexts();
  if (!('error' in got)) {
    contexts.value = got;
  }
});
const asContext = (c: JobContext): ChatContextItem => {
  const project = c.id.startsWith('project:') ? Number(c.id.slice(8)) : null;
  return { id: c.id, title: c.title, project, kind: project !== null ? 'project' : c.id === 'global' ? 'global' : 'personal' };
};
const items = computed(() => contexts.value.filter(c => props.only(c.id)).map(asContext));
const picking = ref(false);
const now = computed(() => items.value.find(c => c.id === props.context) ?? asContext({ id: props.context, title: props.label }));
const expected = computed(() => {
  const member = props.session.agent.value.member;
  return member === null ? '' : 'member:' + String(member.id);
});
function pick(id: string): void {
  picking.value = false;
  if (id !== props.context) {
    emit('context', id);
  }
}
</script>

<template>
  <ContextButton v-model:open="picking" :name="name" :label="label" :now="now" :expected="expected" :items="items" :current="context" @pick="pick"><slot /></ContextButton>
</template>
