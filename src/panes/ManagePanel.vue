<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import ManageSection from '../manage/ManageSection.vue';
import type { ManageView } from '../protocol/index.js';
import { own, personalChat } from '../state/index.js';
import PaneContext from './PaneContext.vue';
import { projectOfContext } from './panes.js';
import '../daemons/words.js';

// The skills or the MCP of one context as a panel: the same section as in the management, its actions sent as the
// server's commands into the member's own chat, the agent's answer shown above and the section read again after it.
// With `switchable` the panel has a switch of the context — the panel of the console; without, it is a part of the
// page of a project.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
const props = withDefaults(defineProps<{ session: Session; kind: 'skills' | 'mcp'; context: string; switchable?: boolean }>(), { switchable: false });
const emit = defineEmits<{ context: [context: string]; skill: [project: number | null, name: string] }>();

const agent = computed(() => props.session.agent.value);
const view = ref<ManageView | null>(null);
const error = ref('');
const loading = ref(true);
let reads = 0;

async function load(): Promise<void> {
  const n = ++reads;
  const project = projectOfContext(props.context);
  const got = await props.session.manage({ kind: props.kind, project, own: props.kind === 'mcp' && props.context.startsWith('member:') });
  if (n !== reads) {
    return;
  }
  loading.value = false;
  error.value = 'error' in got ? got.error : '';
  view.value = 'error' in got ? null : got;
}
// spec: brief/client-app.md#события-панелей — the agent or another device changed the section: read it again
watch(() => props.session.agent.value.panels[props.kind + ':' + props.context], () => void load());
watch(() => `${props.kind}|${props.context}`, () => {
  loading.value = true;
  void load();
});

// skills have no personal context: those of the agent or of a project
const only = (id: string): boolean => props.kind === 'mcp' || !id.startsWith('member:');

const personal = computed(() => (agent.value.member === null ? null : personalChat(agent.value.member.id)));
const messages = computed(() => (personal.value === null ? [] : own(agent.value.conversations, personal.value)?.messages ?? []));
/** the messages of the own chat before the command went; the first answer after it is the agent's answer */
const before = shallowRef<Set<string> | null>(null);
const notSent = ref(false);
const answer = computed(() => {
  const seen = before.value;
  return seen === null ? null : messages.value.find(m => m.author !== 'person' && !seen.has(m.id)) ?? null;
});
const waiting = computed(() => before.value !== null && answer.value === null);

onMounted(() => {
  void load();
  if (personal.value !== null) {
    void props.session.open(personal.value);
  }
});

// spec: brief/skills-mcp.md#включение-и-выключение-скилла (main repository)
const refused = ref<string | null>(null);
async function turn(name: string, on: boolean): Promise<void> {
  refused.value = await props.session.turnSkill(projectOfContext(props.context), name, on);
  await load();
}

async function run(command: string): Promise<void> {
  const chat = personal.value;
  if (chat === null) {
    return;
  }
  notSent.value = false;
  before.value = new Set(messages.value.map(m => m.id));
  if (!(await props.session.send(chat, command))) {
    before.value = null;
    notSent.value = true;
  }
}
watch(answer, (a) => {
  if (a !== null) {
    void load();
  }
});
</script>

<template>
  <div class="flex min-h-0 flex-col gap-2" :data-manage-panel="kind" :data-manage-panel-context="context">
    <div v-if="switchable" class="flex items-center gap-2 text-xs text-muted">
      <PaneContext :session="session" :context="context" :name="kind" :label="t('jobs.context')" :only="only" @context="emit('context', $event)" />
      <span class="truncate">{{ t('panes.' + kind) }}</span>
    </div>
    <p v-if="refused !== null" class="text-xs text-error" role="alert" data-manage-refused>{{ refused }}</p>
    <p v-if="notSent" class="text-xs text-error" role="alert">{{ t('panes.notSent') }}</p>
    <p v-else-if="waiting" class="text-xs text-dimmed" role="status">{{ t('panes.waiting') }}</p>
    <div v-else-if="answer" class="rounded border border-default p-1.5 text-xs whitespace-pre-wrap text-muted" role="status" data-manage-panel-answer>
      <span class="text-dimmed">{{ t('panes.answer') }}</span> {{ answer.text }}
    </div>
    <p v-if="loading" class="text-sm text-dimmed">…</p>
    <p v-else-if="error" class="text-sm text-error" role="alert">{{ error }}</p>
    <ManageSection v-else-if="view" :key="kind + context" :view="view" :disabled="agent.connection !== 'online' || waiting" :opens-skills="agent.features.includes('manage.skill')" :turns-skills="agent.features.includes('manage.skill.turn')" @run="run" @turn="turn" @skill="emit('skill', projectOfContext(context), $event)" />
  </div>
</template>
