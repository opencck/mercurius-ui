<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, onMounted, ref, watch } from 'vue';
import type { Session } from '../app/session.js';
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import ContextButton from '../chat/ContextButton.vue';
import type { ChatContextItem, JobAction, JobContext, JobRow, JobRunRow } from '../protocol/index.js';
import './words.js';

// The jobs of one context as a list that keeps itself current: each row tells what a person needs to judge a job
// (its schedule, state, next run, last result, check, question) and offers the actions the server allows this member.
// A change of any job the member sees (`jobs.changed`) reads the list again. With `contexts` the list has a switch of
// the context — the panel of the console; without, it is the list of one project.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
const props = withDefaults(defineProps<{ session: Session; context: string; switchable?: boolean }>(), { switchable: false });
const emit = defineEmits<{ context: [context: string] }>();

const rows = ref<JobRow[]>([]);
const contexts = ref<JobContext[]>([]);
const loading = ref(true);
const error = ref('');
const answer = ref<{ ok: boolean; text: string } | null>(null);
const busy = ref<string>('');
const asking = ref<number | null>(null);

async function load(): Promise<void> {
  const got = await props.session.jobs(props.context);
  loading.value = false;
  if ('error' in got) {
    error.value = got.error;
    return;
  }
  error.value = '';
  rows.value = got.items;
}

async function loadContexts(): Promise<void> {
  const got = await props.session.jobContexts();
  if (!('error' in got)) {
    contexts.value = got;
  }
}

onMounted(() => {
  void load();
  if (props.switchable) {
    void loadContexts();
  }
});
watch(() => props.context, () => {
  loading.value = true;
  rows.value = [];
  void load();
});
// a job this member sees changed somewhere: the list is read again
watch(() => props.session.agent.value.jobs, () => void load());

/** the contexts of jobs in the shape of the contexts of a conversation: one button and one list for both */
const asContext = (c: JobContext): ChatContextItem => {
  const project = c.id.startsWith('project:') ? Number(c.id.slice(8)) : null;
  return { id: c.id, title: c.title, project, kind: project !== null ? 'project' : c.id === 'global' ? 'global' : 'personal' };
};
const contextItems = computed(() => contexts.value.map(asContext));
const picking = ref(false);
/** the context of the panel, named as the list names it; before the list is read, by its kind alone */
const now = computed(() => contextItems.value.find(c => c.id === props.context) ?? asContext({ id: props.context, title: t('jobs.context') }));
const expected = computed(() => {
  const member = props.session.agent.value.member;
  return member === null ? '' : 'member:' + String(member.id);
});
function pickContext(id: string): void {
  picking.value = false;
  if (id !== props.context) {
    emit('context', id);
  }
}

async function act(row: JobRow, action: JobAction): Promise<void> {
  if (action === 'cancel' && asking.value !== row.id) {
    asking.value = row.id;
    return;
  }
  asking.value = null;
  busy.value = row.id + ':' + action;
  const got = await props.session.jobAct(row.id, action);
  busy.value = '';
  answer.value = 'error' in got ? { ok: false, text: got.error } : got;
  await load();
}

/** the runs of each opened job, read when it opens and again when a job changes */
const runsOf = ref<Record<number, JobRunRow[] | string>>({});
const offersRuns = computed(() => props.session.has('jobs.runs'));
async function readRuns(id: number): Promise<void> {
  const got = await props.session.jobRuns(id);
  runsOf.value = { ...runsOf.value, [id]: 'error' in got ? got.error : got };
}
function toggleRuns(id: number): void {
  if (Object.hasOwn(runsOf.value, id)) {
    runsOf.value = Object.fromEntries(Object.entries(runsOf.value).filter(([k]) => Number(k) !== id));
    return;
  }
  void readRuns(id);
}
watch(() => props.session.agent.value.jobs, () => {
  for (const id of Object.keys(runsOf.value)) {
    void readRuns(Number(id));
  }
});

const ICON: Record<string, string> = { active: 'i-lucide-circle-play', paused: 'i-lucide-circle-pause', waiting: 'i-lucide-message-circle-question', done: 'i-lucide-circle-check' };
const COLOR: Record<string, string> = { active: 'text-success', paused: 'text-dimmed', waiting: 'text-warning', done: 'text-dimmed' };
const ACT_ICON: Record<string, string> = { pause: 'i-lucide-pause', resume: 'i-lucide-play', run_now: 'i-lucide-zap', unask: 'i-lucide-message-circle-x', cancel: 'i-lucide-trash-2' };
/** a time of the server in the zone of the job, shown as the member reads dates */
const when = (iso: string | null, zone: string): string => {
  if (iso === null) {
    return '—';
  }
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short', timeZone: zone || undefined }).format(new Date(iso));
  } catch {
    return iso;
  }
};
</script>

<template>
  <div class="flex min-h-0 flex-col gap-2" data-jobs :data-jobs-context="context">
    <div v-if="switchable" class="flex items-center gap-2 text-xs text-muted" data-jobs-context-row>
      <ContextButton v-model:open="picking" name="jobs" :label="t('jobs.context')" :now="now" :expected="expected" :items="contextItems" :current="context" @pick="pickContext" />
      <span class="truncate">{{ t('jobs.title') }}</span>
    </div>
    <p v-if="loading" class="text-sm text-dimmed">{{ t('jobs.loading') }}</p>
    <p v-else-if="error" class="text-sm text-error" role="alert">{{ error }}</p>
    <p v-else-if="rows.length === 0" class="text-sm text-dimmed" data-jobs-empty>{{ t('jobs.none') }}</p>
    <p v-if="answer" class="text-xs" :class="answer.ok ? 'text-success' : 'text-error'" role="status" data-jobs-answer>{{ answer.text }}</p>
    <ul class="flex flex-col gap-2">
      <li v-for="row in rows" :key="row.id" class="flex min-w-0 flex-col gap-1 rounded border border-default px-2 py-1.5" :data-job="row.id">
        <div class="flex min-w-0 items-center gap-2">
          <UIcon :name="ICON[row.state] ?? 'i-lucide-calendar-clock'" class="shrink-0" :class="COLOR[row.state]" />
          <span class="min-w-0 flex-1 truncate text-sm font-medium">#{{ row.id }} {{ row.title }}</span>
          <span class="shrink-0 text-xs" :class="COLOR[row.state]" :data-job-state="row.state">{{ t('jobs.state.' + row.state) }}</span>
        </div>
        <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-dimmed">
          <span>{{ row.schedule }}</span>
          <span v-if="row.mode === 'report'" :title="t('jobs.mode.reportHint')" data-job-mode>{{ t('jobs.mode.report') }}</span>
          <span v-if="row.onChange" data-job-on-change>{{ t('jobs.onChange') }}</span>
          <span v-if="row.next">{{ t('jobs.next') }}: {{ when(row.next, row.zone) }}</span>
          <span>{{ t('jobs.runs') }}: {{ row.runs }}</span>
          <span v-if="row.place">{{ t('jobs.place') }} {{ row.place }}</span>
          <span v-if="row.tokens">{{ t('jobs.tokens') }}: {{ row.tokens }}</span>
          <span v-if="row.filter">{{ t('jobs.filter') }} {{ row.filter }}</span>
        </div>
        <p v-if="row.day !== null && row.day.runs > 0" class="text-xs text-dimmed" data-job-day>{{ fill('jobs.day', { runs: row.day.runs, model: row.day.model, tokens: row.day.tokens }) }}<template v-if="row.day.share !== null"> · {{ fill('jobs.dayShare', { share: row.day.share }) }}</template></p>
        <p v-if="row.held !== null" class="text-xs text-warning" data-job-held>{{ fill('jobs.held', { n: row.held.count }) }}<template v-if="row.held.reason !== null"> — {{ t('jobs.held.' + row.held.reason) }}</template></p>
        <p v-if="row.check" class="truncate font-mono text-xs text-dimmed">{{ t('jobs.check') }}: {{ row.check }}</p>
        <p v-if="row.question" class="text-xs text-warning" data-job-question>
          {{ t('jobs.question') }} #{{ row.question.id }}: {{ row.question.text }}<template v-if="row.question.until"> · {{ t('jobs.until') }} {{ when(row.question.until, row.zone) }}</template>
        </p>
        <p v-if="row.result" class="line-clamp-2 text-xs text-muted">{{ t('jobs.result') }}: {{ row.result }}</p>
        <div v-if="row.actions.length > 0 || offersRuns" class="flex flex-wrap items-center gap-1">
          <UButton
            v-if="offersRuns" size="xs" variant="ghost" color="neutral" icon="i-lucide-history" :data-job-runs-toggle="row.id"
            :label="t('jobs.runsTitle')" :trailing-icon="Object.hasOwn(runsOf, row.id) ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" @click="toggleRuns(row.id)"
          />
          <UButton
            v-for="a in row.actions" :key="a" size="xs" variant="ghost" :color="a === 'cancel' ? 'error' : 'neutral'" :icon="ACT_ICON[a]"
            :loading="busy === row.id + ':' + a" :data-job-act="a"
            :label="a === 'cancel' && asking === row.id ? t('jobs.cancel.confirm') : t('jobs.act.' + a)"
            @click="act(row, a)"
          />
        </div>
        <template v-if="Object.hasOwn(runsOf, row.id)">
          <p v-if="typeof runsOf[row.id] === 'string'" class="text-xs text-error" role="alert">{{ runsOf[row.id] }}</p>
          <p v-else-if="(runsOf[row.id] as JobRunRow[]).length === 0" class="text-xs text-dimmed">{{ t('jobs.runsNone') }}</p>
          <ul v-else class="flex flex-col gap-0.5 border-s border-default ps-2" :data-job-runs="row.id">
            <li v-for="r in (runsOf[row.id] as JobRunRow[])" :key="r.number" class="flex min-w-0 flex-col text-xs" :data-job-run="r.number">
              <span class="text-dimmed">№{{ r.number }} · {{ when(r.at, row.zone) }} · <span :data-job-run-outcome="r.outcome">{{ t('jobs.run.' + r.outcome) }}</span><template v-if="r.tokens > 0"> · {{ r.tokens }} {{ t('jobs.tokensShort') }}</template></span>
              <span v-if="r.result" class="line-clamp-2 text-muted">{{ r.result }}</span>
              <span v-if="r.actions" class="text-muted" data-job-run-actions>{{ t('jobs.run.actions') }}: {{ r.actions }}</span>
            </li>
          </ul>
        </template>
      </li>
    </ul>
  </div>
</template>
