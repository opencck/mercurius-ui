<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import PaneContext from '../panes/PaneContext.vue';
import type { BrowserStep, BrowserTabAction, BrowserTabRow, FileRef } from '../protocol/index.js';
import TabLive from './TabLive.vue';
import TabPicture from './TabPicture.vue';
import './words.js';

// The tabs of the agent's browser in one context: how each page looks, whose it is (a chat, a job, a daemon), what the
// agent does in it now, whether it waits for a person (a login handed over) and how long it stands idle. A press opens
// the page live, to act in it beside the agent, with what was done in it. Who manages the context may watch, close a tab
// or release the tabs of its holder.
// spec: brief/internet.md#просмотр-вкладки (main repository)
// spec: brief/internet.md#управление-вкладкой (main repository)
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
const props = withDefaults(defineProps<{
  session: Session; context: string; switchable?: boolean;
  /** the tab opened at once: a link named it */
  start?: string | null;
  /** saves a file a page downloaded; without it the file is only named */
  download?: ((chat: string, file: FileRef) => void) | null | undefined;
}>(), { switchable: false, start: null, download: null });
const emit = defineEmits<{ context: [context: string] }>();

const rows = ref<BrowserTabRow[]>([]);
const note = ref('');
const loading = ref(true);
const error = ref('');
const answer = ref<{ ok: boolean; text: string } | null>(null);
const busy = ref('');

async function load(): Promise<void> {
  const got = await props.session.browserTabs(props.context);
  loading.value = false;
  if ('error' in got) {
    error.value = got.error;
    return;
  }
  error.value = '';
  rows.value = got.items;
  note.value = got.note;
  readAt.value = now.value = Date.now();
}

/** when the list was read, and now: what was done grows older between two readings */
const readAt = ref(Date.now());
const now = ref(Date.now());
let clock: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  clock = setInterval(() => {
    now.value = Date.now();
  }, 5000);
});

/** the tab watched live */
const watched = ref<string | null>(props.start);
/** a server that gives no control shows pictures */
const acts = computed(() => props.session.agent.value.features.includes('browser.control'));
const tab = computed(() => rows.value.find(r => r.id === watched.value) ?? null);

/** What a step says: the deed of the agent, or who of the people acted and how. */
const said = (s: BrowserStep): string => (s.op !== 'human' ? opName(s.op) : [s.who || t('browserTabs.person'), (s.acts ?? []).map(a => t('browserTabs.did.' + a)).filter(w => !w.startsWith('browserTabs.')).join(', ')].filter(w => w !== '').join(': '));
const running = (row: BrowserTabRow): BrowserStep | null => row.steps.find(s => s.state === 'running') ?? null;
const opName = (op: string): string => (t('browserTabs.op.' + op) === 'browserTabs.op.' + op ? op : t('browserTabs.op.' + op));
const period = (s: number): string => (s < 60 ? String(s) + ' ' + t('browserTabs.sec') : s < 3600 ? String(Math.floor(s / 60)) + ' ' + t('browserTabs.min') : String(Math.floor(s / 3600)) + ' ' + t('browserTabs.hour'));
function when(step: BrowserStep): string {
  const s = step.ago + Math.floor((now.value - readAt.value) / 1000);
  return s < 5 ? t('browserTabs.now') : t('browserTabs.ago').replace('{n}', period(s));
}
const BY = ['chat', 'job', 'daemon'];
function whose(row: BrowserTabRow): string {
  const kind = row.holder.split(':')[0] ?? '';
  return [BY.includes(kind) ? t('browserTabs.by.' + kind) : row.holder, row.who === '' ? '' : '«' + row.who + '»'].filter(w => w !== '').join(' ');
}
const siteOf = (row: BrowserTabRow): string => (/^https?:\/\/([^/?#]+)/.exec(row.url)?.[1] ?? '');
const titleOf = (row: BrowserTabRow): string => row.title || siteOf(row) || t('browserTabs.empty');

// spec: brief/client-app.md#события-панелей — the server tells when what this list shows changed
onMounted(() => void load());
watch(() => props.session.agent.value.panels['browser:' + props.context], () => void load());
// the service of the browser closes an idle tab by itself and does not tell: a rare look catches it
let timer: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  timer = setInterval(() => void load(), 300_000);
});
onUnmounted(() => {
  for (const one of [timer, clock]) {
    if (one !== null) {
      clearInterval(one);
    }
  }
});
watch(() => props.context, () => {
  loading.value = true;
  watched.value = null;
  rows.value = [];
  void load();
});

async function act(row: BrowserTabRow, action: BrowserTabAction): Promise<void> {
  busy.value = row.id + ':' + action;
  const got = await props.session.browserTabAct(props.context, row.id, action);
  busy.value = '';
  answer.value = 'error' in got ? { ok: false, text: got.error } : got;
  await load();
}
</script>

<template>
  <div class="flex min-h-0 flex-col gap-2" data-browser-tabs :data-browser-tabs-context="context">
    <div v-if="switchable" class="flex items-center gap-2 text-xs text-muted">
      <PaneContext :session="session" :context="context" name="browser" :label="t('jobs.context')" :only="id => id !== 'global'" @context="emit('context', $event)" />
      <span class="truncate">{{ t('browserTabs.title') }}</span>
    </div>
    <p v-if="loading" class="text-sm text-dimmed">{{ t('browserTabs.loading') }}</p>
    <p v-else-if="error" class="text-sm text-error" role="alert">{{ error }}</p>
    <p v-else-if="rows.length === 0 && watched === null" class="text-sm text-dimmed" data-browser-tabs-empty>{{ note || t('browserTabs.none') }}</p>
    <p v-if="answer" class="text-xs" :class="answer.ok ? 'text-success' : 'text-error'" role="status">{{ answer.text }}</p>
    <section v-if="watched !== null" class="flex min-w-0 flex-col gap-2" data-browser-watch @keydown.esc.stop="watched = null">
      <div class="flex min-w-0 items-center gap-1">
        <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-arrow-left" autofocus :label="t('browserTabs.back')" data-browser-back @click="watched = null" />
        <span v-if="tab" class="ms-auto flex shrink-0 items-center gap-1 text-xs text-muted"><span class="size-2 animate-pulse rounded-full bg-error" />{{ t('browserTabs.live') }}</span>
      </div>
      <p v-if="tab === null" v-show="!loading" class="text-sm text-dimmed" role="status" data-browser-gone>{{ t('browserTabs.gone') }}</p>
      <p v-else-if="!tab.watch" class="text-sm text-dimmed" role="status">{{ t('browserTabs.notYours') }}</p>
      <template v-else>
        <p class="truncate text-sm font-medium" :title="tab.title">{{ titleOf(tab) }}</p>
        <TabLive v-if="acts" :key="tab.id" :session="session" :at="{ context, profile: tab.profile, id: tab.id }" :download="download" @gone="load()" />
        <template v-else>
          <a v-if="tab.url" :data-href="tab.url" class="truncate rounded border border-default bg-elevated px-2 py-1 font-mono text-xs text-muted" :title="tab.url" data-browser-address>{{ tab.url }}</a>
          <TabPicture :key="tab.id" :session="session" :context="context" :tab="tab" live class="w-full" />
          <p class="text-xs text-dimmed">{{ t('browserTabs.onlyLook') }}</p>
        </template>
        <p class="truncate text-xs text-muted">{{ whose(tab) }}<template v-if="tab.profile !== 'main'"> · {{ t('browserTabs.profile') }} {{ tab.profile }}</template></p>
        <div v-if="tab.actions.length > 0" class="flex flex-wrap items-center gap-1">
          <UButton
            v-for="a in tab.actions" :key="a" size="xs" variant="ghost" :color="a === 'close' ? 'error' : 'neutral'" :icon="a === 'close' ? 'i-lucide-x' : 'i-lucide-unlock'"
            :loading="busy === tab.id + ':' + a" :label="t('browserTabs.act.' + a)" @click="act(tab, a)"
          />
        </div>
        <h4 class="text-xs font-medium text-dimmed">{{ t('browserTabs.steps') }}</h4>
        <p v-if="tab.steps.length === 0" class="text-xs text-dimmed">{{ t('browserTabs.noSteps') }}</p>
        <ol class="flex flex-col gap-0.5 text-xs" data-browser-steps>
          <li v-for="(s, i) in [...tab.steps].reverse()" :key="i" class="flex min-w-0 items-center gap-1.5">
            <UIcon :name="s.state === 'running' ? 'i-lucide-loader-circle' : s.state === 'failed' ? 'i-lucide-circle-x' : 'i-lucide-circle-check'" class="shrink-0" :class="s.state === 'running' ? 'animate-spin text-primary' : s.state === 'failed' ? 'text-error' : 'text-success'" />
            <UIcon v-if="s.op === 'human'" name="i-lucide-user" class="shrink-0 text-dimmed" />
            <span class="min-w-0 truncate" :title="said(s)">{{ said(s) }}</span>
            <span v-if="s.host" class="min-w-0 truncate text-dimmed">{{ s.host }}</span>
            <span v-if="s.state === 'failed'" class="shrink-0 text-error">{{ t('browserTabs.failed') }}</span>
            <span class="ms-auto shrink-0 text-dimmed">{{ when(s) }}</span>
          </li>
        </ol>
      </template>
    </section>
    <ul v-else class="flex flex-col gap-2">
      <li v-for="row in rows" :key="row.id" class="flex min-w-0 items-start gap-2 rounded border border-default p-2" :data-browser-tab="row.id">
        <button v-if="row.watch" type="button" class="w-28 shrink-0 cursor-pointer rounded hover:ring-2 hover:ring-primary focus-visible:ring-2 focus-visible:ring-primary" :title="t('browserTabs.watch')" :aria-label="t('browserTabs.watch') + ': ' + titleOf(row)" data-browser-open @click="watched = row.id">
          <TabPicture :session="session" :context="context" :tab="row" :stamp="readAt" />
        </button>
        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <button v-if="row.watch" type="button" tabindex="-1" class="w-fit max-w-full cursor-pointer truncate text-start text-sm font-medium hover:text-primary" :title="row.title" data-browser-open-title @click="watched = row.id">{{ titleOf(row) }}</button>
          <p v-else class="truncate text-sm font-medium" :title="row.title">{{ titleOf(row) }}</p>
          <a v-if="siteOf(row)" :data-href="row.url" class="truncate font-mono text-xs text-dimmed" :title="row.url">{{ siteOf(row) }}</a>
          <p v-if="running(row)" class="flex min-w-0 items-center gap-1 text-xs text-primary" data-browser-tab-working>
            <UIcon name="i-lucide-loader-circle" class="shrink-0 animate-spin" /><span class="truncate">{{ opName(running(row)!.op) }}</span>
          </p>
          <p v-else-if="row.handoff" class="flex items-center gap-1 text-xs text-warning" data-browser-tab-handoff><UIcon name="i-lucide-hand" class="shrink-0" />{{ t('browserTabs.handoff') }}</p>
          <p v-else class="truncate text-xs text-dimmed">{{ row.steps.length > 0 ? said(row.steps[row.steps.length - 1]!) + ' · ' + when(row.steps[row.steps.length - 1]!) : t('browserTabs.idle') + ': ' + row.idleMinutes + ' ' + t('browserTabs.min') }}</p>
          <p class="truncate text-xs text-dimmed" :title="whose(row)">{{ whose(row) }}<template v-if="row.profile !== 'main'"> · {{ t('browserTabs.profile') }} {{ row.profile }}</template></p>
        </div>
        <UButton
          v-if="row.actions.includes('close')" size="xs" variant="ghost" color="neutral" icon="i-lucide-x" :loading="busy === row.id + ':close'" data-browser-tab-act="close"
          :title="t('browserTabs.act.close')" :aria-label="t('browserTabs.act.close')" @click="act(row, 'close')"
        />
      </li>
    </ul>
  </div>
</template>
