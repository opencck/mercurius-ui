<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import UInput from '@nuxt/ui/components/Input.vue';
import { onMounted, ref, watch } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import { partState } from '../console/steps.js';
import PaneContext from '../panes/PaneContext.vue';
import type { SubagentAction, SubagentRow } from '../protocol/index.js';
import './words.js';

// The subagents of one context, those running and those of the last week: the background delegations of its
// conversations and the parts a turn waited for, told apart by a mark. Each has its parts (the goal, the state, the
// summary of the report). Who started a delegation (or an
// owner of the agent) may stop it, stop a part or give a running part a word. With `switchable` the list has a switch
// of the context — the panel of the console; without, it is the list of a project.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
const props = withDefaults(defineProps<{ session: Session; context: string; switchable?: boolean; /** the screen can open the run of a part */ opens?: boolean }>(), { switchable: false, opens: false });
const emit = defineEmits<{ context: [context: string]; run: [part: { run: number; goal: string }] }>();

const rows = ref<SubagentRow[]>([]);
const loading = ref(true);
const error = ref('');
const answer = ref<{ ok: boolean; text: string } | null>(null);
const busy = ref('');
/** the part whose field of a word is open: `<delegation>:<position>` */
const steering = ref('');
const word = ref('');

async function load(): Promise<void> {
  const got = await props.session.subagents(props.context);
  loading.value = false;
  if ('error' in got) {
    error.value = got.error;
    return;
  }
  error.value = '';
  rows.value = got.items;
}

// subagents work and end by themselves: the list is read again while it is open
// spec: brief/client-app.md#события-панелей — the server tells when what this list shows changed
onMounted(() => void load());
watch(() => props.session.agent.value.panels['subagents:' + props.context], () => void load());
watch(() => props.context, () => {
  loading.value = true;
  rows.value = [];
  void load();
});

async function act(id: number, action: SubagentAction, position = 0): Promise<void> {
  const key = id + ':' + position;
  if (action === 'steer' && steering.value !== key) {
    steering.value = key;
    word.value = '';
    return;
  }
  busy.value = key + ':' + action;
  const got = await props.session.subagentAct(id, action, position, action === 'steer' ? word.value : '');
  busy.value = '';
  if (action === 'steer') {
    steering.value = '';
  }
  answer.value = 'error' in got ? { ok: false, text: got.error } : got;
  await load();
}

const minutes = (s: number): string => (s >= 60 ? String(Math.round(s / 60)) + ' ' + t('subagents.min') : String(s) + ' ' + t('subagents.sec'));
// ref: references/hermes-agent/apps/desktop/src/app/agents/index.tsx@e96221fa:L282-L299 (DelegationGroup) — what moves is what still works
const ROW_ICON: Record<string, string> = { running: 'i-lucide-loader', done: 'i-lucide-circle-check', stopped: 'i-lucide-circle-stop' };
const ROW_COLOR: Record<string, string> = { running: 'text-success', done: 'text-success', stopped: 'text-dimmed' };
const PART_ICON: Record<string, string> = { running: 'i-lucide-loader', waiting: 'i-lucide-hourglass', done: 'i-lucide-circle-check', failed: 'i-lucide-circle-alert', limit: 'i-lucide-circle-alert', stopped: 'i-lucide-circle-stop' };
const PART_COLOR: Record<string, string> = { running: 'text-success', waiting: 'text-dimmed', done: 'text-success', failed: 'text-error', limit: 'text-warning', stopped: 'text-dimmed' };
</script>

<template>
  <div class="flex min-h-0 flex-col gap-2" data-subagents :data-subagents-context="context">
    <div v-if="switchable" class="flex items-center gap-2 text-xs text-muted">
      <PaneContext :session="session" :context="context" name="subagents" :label="t('jobs.context')" @context="emit('context', $event)" />
      <span class="truncate">{{ t('subagents.title') }}</span>
    </div>
    <p v-if="loading" class="text-sm text-dimmed">{{ t('subagents.loading') }}</p>
    <p v-else-if="error" class="text-sm text-error" role="alert">{{ error }}</p>
    <p v-else-if="rows.length === 0" class="text-sm text-dimmed" data-subagents-empty>{{ t('subagents.none') }}</p>
    <p v-if="answer" class="text-xs" :class="answer.ok ? 'text-success' : 'text-error'" role="status" data-subagents-answer>{{ answer.text }}</p>
    <ul class="flex flex-col gap-2">
      <li v-for="row in rows" :key="row.key" class="flex min-w-0 flex-col gap-1 rounded border border-default border-s-2 px-2 py-1.5" :class="row.turn ? 'border-s-primary' : 'border-s-violet-500'" :data-delegation="row.key" :data-delegation-kind="row.turn ? 'turn' : 'background'">
        <div class="flex min-w-0 items-center gap-2">
          <span class="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-medium" :title="t(row.turn ? 'subagents.turnHint' : 'subagents.backgroundHint')">
            <UIcon :name="row.turn ? 'i-lucide-messages-square' : 'i-lucide-git-fork'" class="shrink-0" :class="row.turn ? 'text-primary' : 'text-violet-500'" />
            <span class="truncate">{{ t(row.turn ? 'subagents.turn' : 'subagents.background') }}<span v-if="!row.turn" class="font-normal text-dimmed"> #{{ row.id }}</span></span>
          </span>
          <span class="inline-flex shrink-0 items-center gap-1 text-xs" :class="ROW_COLOR[row.status] ?? 'text-dimmed'" :data-delegation-status="row.status">
            <UIcon v-if="ROW_ICON[row.status]" :name="ROW_ICON[row.status]!" class="shrink-0" :class="row.status === 'running' ? 'animate-spin' : ''" aria-hidden="true" data-delegation-icon />{{ row.stopping && row.status === 'running' ? t('subagents.stopping') : t('subagents.status.' + row.status) }}<template v-if="row.status === 'running' && row.secondsLeft > 0"> · {{ t('subagents.left') }} {{ minutes(row.secondsLeft) }}</template>
          </span>
          <UButton
            v-for="a in row.actions" :key="a" size="xs" variant="ghost" color="error" icon="i-lucide-square" :loading="busy === row.id + ':0:' + a" :data-delegation-act="a"
            :label="t('subagents.act.' + a)" @click="act(row.id, a)"
          />
        </div>
        <ul class="flex flex-col gap-1 border-s border-default ps-2">
          <li v-for="p in row.parts" :key="p.position" class="flex min-w-0 flex-col gap-0.5" :data-subagent="row.key + ':' + p.position">
            <div class="flex min-w-0 items-center gap-1.5 text-xs">
              <UIcon :name="PART_ICON[p.state] ?? 'i-lucide-bot'" class="shrink-0" :class="[PART_COLOR[p.state] ?? 'text-dimmed', p.state === 'running' ? 'animate-spin' : '']" />
              <!-- spec: brief/client-app.md#ход-субагента (main repository) -->
              <button v-if="opens && p.run !== null" type="button" class="min-w-0 flex-1 truncate text-start hover:underline" :title="p.goal" data-subagent-open @click="emit('run', { run: p.run, goal: p.goal })">{{ p.position }}. {{ p.goal }}</button>
              <span v-else class="min-w-0 flex-1 truncate" :title="p.goal">{{ p.position }}. {{ p.goal }}</span>
              <span class="shrink-0 text-dimmed" :data-subagent-state="p.state">{{ partState(p) }}<template v-if="p.tokens > 0"> · {{ p.tokens }} {{ t('subagents.tokens') }}</template></span>
            </div>
            <p v-if="p.summary" class="line-clamp-3 text-xs text-muted">{{ t('subagents.report') }}: {{ p.summary }}</p>
            <div v-if="p.actions.length > 0" class="flex flex-wrap items-center gap-1">
              <UButton
                v-for="a in p.actions" :key="a" size="xs" variant="ghost" :color="a === 'stop_part' ? 'error' : 'neutral'" :icon="a === 'stop_part' ? 'i-lucide-square' : 'i-lucide-message-square-plus'"
                :loading="busy === row.id + ':' + p.position + ':' + a" :data-subagent-act="a" :label="t('subagents.act.' + a)" @click="act(row.id, a, p.position)"
              />
            </div>
            <form v-if="steering === row.id + ':' + p.position" class="flex items-center gap-1" @submit.prevent="act(row.id, 'steer', p.position)">
              <UInput v-model="word" size="xs" class="min-w-0 flex-1" :placeholder="t('subagents.steer.placeholder')" data-subagent-word />
              <UButton type="submit" size="xs" :disabled="word.trim() === ''" data-subagent-word-send>{{ t('subagents.steer.send') }}</UButton>
            </form>
          </li>
        </ul>
        <!-- the parts say the same when they have their summaries -->
        <p v-if="row.report && !row.parts.some(p => p.summary !== '')" class="line-clamp-3 text-xs text-muted">{{ t('subagents.report') }}: {{ row.report }}</p>
      </li>
    </ul>
  </div>
</template>
