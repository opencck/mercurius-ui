<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { onMounted, onUnmounted, ref, watch } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import PaneContext from '../panes/PaneContext.vue';
import type { DaemonAction, DaemonRow } from '../protocol/index.js';
import './words.js';

// The daemons of one context as a list that keeps itself current: each row tells what a person needs to judge a
// daemon (its state, command, ports, failures, why it stands still) and offers the actions the server allows this
// member; the end of its log opens under it. Daemons are created and changed by the agent, not here. With
// `switchable` the list has a switch of the context — the panel of the console; without, it is the list of a project.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
const props = withDefaults(defineProps<{ session: Session; context: string; switchable?: boolean }>(), { switchable: false });
const emit = defineEmits<{ context: [context: string] }>();

const rows = ref<DaemonRow[]>([]);
const loading = ref(true);
const error = ref('');
const answer = ref<{ ok: boolean; text: string } | null>(null);
const busy = ref('');
const asking = ref<number | null>(null);
const logs = ref<Record<number, string>>({});

async function load(): Promise<void> {
  const got = await props.session.daemons(props.context);
  loading.value = false;
  if ('error' in got) {
    error.value = got.error;
    return;
  }
  error.value = '';
  rows.value = got.items;
}

// a daemon changes state by itself (it ends, restarts, fails): the list is read again while it is open
let timer: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  void load();
  timer = setInterval(() => void load(), 20_000);
});
onUnmounted(() => {
  if (timer !== null) {
    clearInterval(timer);
  }
});
watch(() => props.context, () => {
  loading.value = true;
  rows.value = [];
  logs.value = {};
  void load();
});

async function act(row: DaemonRow, action: DaemonAction): Promise<void> {
  if (action === 'delete' && asking.value !== row.id) {
    asking.value = row.id;
    return;
  }
  asking.value = null;
  busy.value = row.id + ':' + action;
  const got = await props.session.daemonAct(row.id, action);
  busy.value = '';
  answer.value = 'error' in got ? { ok: false, text: got.error } : got;
  await load();
}

async function toggleLog(id: number): Promise<void> {
  if (Object.hasOwn(logs.value, id)) {
    logs.value = Object.fromEntries(Object.entries(logs.value).filter(([k]) => Number(k) !== id));
    return;
  }
  const got = await props.session.daemonLog(id);
  logs.value = { ...logs.value, [id]: typeof got === 'string' ? got : got.error };
}

const ICON: Record<string, string> = { running: 'i-lucide-circle-play', waiting: 'i-lucide-timer', stopped: 'i-lucide-circle-stop', failed: 'i-lucide-circle-alert' };
const COLOR: Record<string, string> = { running: 'text-success', waiting: 'text-warning', stopped: 'text-dimmed', failed: 'text-error' };
const ACT_ICON: Record<string, string> = { start: 'i-lucide-play', stop: 'i-lucide-square', restart: 'i-lucide-rotate-cw', delete: 'i-lucide-trash-2' };
</script>

<template>
  <div class="flex min-h-0 flex-col gap-2" data-daemons :data-daemons-context="context">
    <div v-if="switchable" class="flex items-center gap-2 text-xs text-muted">
      <PaneContext :session="session" :context="context" name="daemons" :label="t('jobs.context')" @context="emit('context', $event)" />
      <span class="truncate">{{ t('daemons.title') }}</span>
    </div>
    <p v-if="loading" class="text-sm text-dimmed">{{ t('daemons.loading') }}</p>
    <p v-else-if="error" class="text-sm text-error" role="alert">{{ error }}</p>
    <p v-else-if="rows.length === 0" class="text-sm text-dimmed" data-daemons-empty>{{ t('daemons.none') }}</p>
    <p v-if="answer" class="text-xs" :class="answer.ok ? 'text-success' : 'text-error'" role="status" data-daemons-answer>{{ answer.text }}</p>
    <ul class="flex flex-col gap-2">
      <li v-for="row in rows" :key="row.id" class="flex min-w-0 flex-col gap-1 rounded border border-default px-2 py-1.5" :data-daemon="row.id">
        <div class="flex min-w-0 items-center gap-2">
          <UIcon :name="ICON[row.state] ?? 'i-lucide-cog'" class="shrink-0" :class="COLOR[row.state]" />
          <span class="min-w-0 flex-1 truncate text-sm font-medium">{{ row.name }}</span>
          <span class="shrink-0 text-xs" :class="COLOR[row.state]" :data-daemon-state="row.state">{{ t('daemons.state.' + row.state) }}</span>
        </div>
        <p class="truncate font-mono text-xs text-dimmed" :title="row.command">{{ row.command }}</p>
        <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-dimmed">
          <span v-if="row.ports.length > 0" data-daemon-ports>{{ t('daemons.ports') }}: {{ row.ports.join(', ') }}</span>
          <span v-if="row.secrets.length > 0">{{ t('daemons.secrets') }}: {{ row.secrets.join(', ') }}</span>
          <span v-if="row.autostart">{{ t('daemons.autostart') }}</span>
          <span>{{ t('daemons.restart') }}: {{ row.restart }}</span>
          <span v-if="row.failures > 0">{{ t('daemons.failures') }}: {{ row.failures }}</span>
        </div>
        <p v-if="row.note" class="line-clamp-2 text-xs" :class="row.state === 'failed' ? 'text-error' : 'text-muted'">{{ row.note }}</p>
        <div class="flex flex-wrap items-center gap-1">
          <UButton
            size="xs" variant="ghost" color="neutral" icon="i-lucide-scroll-text" :data-daemon-log-toggle="row.id"
            :label="t('daemons.log')" :trailing-icon="Object.hasOwn(logs, row.id) ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" @click="toggleLog(row.id)"
          />
          <UButton
            v-for="a in row.actions" :key="a" size="xs" variant="ghost" :color="a === 'delete' ? 'error' : 'neutral'" :icon="ACT_ICON[a]"
            :loading="busy === row.id + ':' + a" :data-daemon-act="a"
            :label="a === 'delete' && asking === row.id ? t('daemons.delete.confirm') : t('daemons.act.' + a)"
            @click="act(row, a)"
          />
        </div>
        <pre v-if="Object.hasOwn(logs, row.id)" class="max-h-60 overflow-auto rounded bg-elevated p-1.5 font-mono text-[11px] whitespace-pre-wrap text-muted" :data-daemon-log="row.id">{{ logs[row.id] || t('daemons.logEmpty') }}</pre>
      </li>
    </ul>
  </div>
</template>
