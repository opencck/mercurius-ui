<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { onMounted, onUnmounted, ref, watch } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import PaneContext from '../panes/PaneContext.vue';
import type { BrowserTabAction, BrowserTabRow } from '../protocol/index.js';
import './words.js';

// The tabs of the browser profile of one context: whose each is (a chat, a job, a daemon), whether it waits for a
// person (a login handed over), how long it stands idle and what page it shows. Who manages the context may close a
// tab or release the tabs of its holder.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
const props = withDefaults(defineProps<{ session: Session; context: string; switchable?: boolean }>(), { switchable: false });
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
}

// spec: brief/client-app.md#события-панелей — the server tells when what this list shows changed
onMounted(() => void load());
watch(() => props.session.agent.value.panels['browser:' + props.context], () => void load());
// the service of the browser closes an idle tab by itself and does not tell: a rare look catches it
let timer: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  timer = setInterval(() => void load(), 300_000);
});
onUnmounted(() => {
  if (timer !== null) {
    clearInterval(timer);
  }
});
watch(() => props.context, () => {
  loading.value = true;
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
    <p v-else-if="rows.length === 0" class="text-sm text-dimmed" data-browser-tabs-empty>{{ note || t('browserTabs.none') }}</p>
    <p v-if="answer" class="text-xs" :class="answer.ok ? 'text-success' : 'text-error'" role="status">{{ answer.text }}</p>
    <ul class="flex flex-col gap-2">
      <li v-for="row in rows" :key="row.id" class="flex min-w-0 flex-col gap-1 rounded border border-default px-2 py-1.5" :data-browser-tab="row.id">
        <div class="flex min-w-0 items-center gap-2">
          <UIcon name="i-lucide-app-window" class="shrink-0" :class="row.handoff ? 'text-warning' : 'text-dimmed'" />
          <span class="min-w-0 flex-1 truncate text-sm font-medium" :title="row.title">{{ row.title || row.name }}</span>
          <span v-if="row.handoff" class="shrink-0 text-xs text-warning" data-browser-tab-handoff>{{ t('browserTabs.handoff') }}</span>
        </div>
        <p v-if="row.url" class="truncate font-mono text-xs text-dimmed" :title="row.url">{{ row.url }}</p>
        <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-dimmed">
          <span>{{ row.name }}</span>
          <span>{{ t('browserTabs.holder') }}: {{ row.holder }}</span>
          <span>{{ t('browserTabs.idle') }}: {{ row.idleMinutes }} {{ t('browserTabs.min') }}</span>
        </div>
        <div v-if="row.actions.length > 0" class="flex flex-wrap items-center gap-1">
          <UButton
            v-for="a in row.actions" :key="a" size="xs" variant="ghost" :color="a === 'close' ? 'error' : 'neutral'" :icon="a === 'close' ? 'i-lucide-x' : 'i-lucide-unlock'"
            :loading="busy === row.id + ':' + a" :data-browser-tab-act="a" :label="t('browserTabs.act.' + a)" @click="act(row, a)"
          />
        </div>
      </li>
    </ul>
  </div>
</template>
