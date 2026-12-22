<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, onMounted, ref, watch } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import PaneContext from '../panes/PaneContext.vue';
import type { MachineAction, MachineRow } from '../protocol/index.js';
import type { LiveKind } from './live.js';
import MachineLive from './MachineLive.vue';
import './words.js';

// The machines of one context: the member's own, those of a project, or all outside projects for the owner of the
// agent. A row says whether the machine is on the line, what it shares, its default folder (only to its holder) and
// how many of its skills a run here gets and how many wait. The machines on the line come first, then the remembered
// ones, then those disconnected for good; the buttons are what the server allows this member. With `switchable` the list has a switch of the context — the panel of the console.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
const props = withDefaults(defineProps<{ session: Session; context: string; switchable?: boolean }>(), { switchable: false });
const emit = defineEmits<{ context: [context: string] }>();

const rows = ref<MachineRow[]>([]);
const loading = ref(true);
const error = ref('');

async function load(): Promise<void> {
  const got = await props.session.machines(props.context);
  loading.value = false;
  if ('error' in got) {
    error.value = got.error;
    return;
  }
  error.value = '';
  rows.value = got.items;
}

// spec: brief/client-app.md#события-панелей — the server tells when a machine came, went or its skills changed
onMounted(() => void load());
watch(() => props.session.agent.value.panels['machines:' + props.context], () => void load());
watch(() => props.context, () => {
  loading.value = true;
  rows.value = [];
  void load();
});

type Group = 'online' | 'offline' | 'revoked';
const groupOf = (m: MachineRow): Group => (m.status === 'revoked' ? 'revoked' : m.online ? 'online' : 'offline');
const groups = computed(() => (['online', 'offline', 'revoked'] as const).map(id => ({ id, rows: rows.value.filter(m => groupOf(m) === id) })).filter(g => g.rows.length > 0));

// spec: brief/connections.md#список-машин-и-отзыв (main repository) — what cannot be taken back asks first
const ICONS: Record<MachineAction, string> = { revoke: 'i-lucide-unplug', delete: 'i-lucide-trash-2', unbind: 'i-lucide-folder-x', rebind: 'i-lucide-folder-check' };
const asking = ref<{ id: number; action: MachineAction } | null>(null);
const busy = ref(false);
const failed = ref('');
async function act(m: MachineRow, action: MachineAction): Promise<void> {
  if (action !== 'rebind' && (asking.value?.id !== m.id || asking.value.action !== action)) {
    asking.value = { id: m.id, action };
    return;
  }
  asking.value = null;
  busy.value = true;
  const got = await props.session.machineAct(props.context, m.id, action);
  busy.value = false;
  failed.value = 'error' in got ? got.error : '';
  await load();
}
/** the machine looked at live in this list, and what was asked first */
const looking = ref<{ id: number; first: LiveKind } | null>(null);
const heard = (m: MachineRow): boolean => m.live.some(l => l !== 'screen');
async function forgetWatcher(m: MachineRow, member: number, kind: LiveKind): Promise<void> {
  const got = await props.session.machineWatcherForget(m.id, member, kind);
  failed.value = 'error' in got ? got.error : '';
  await load();
}
const seenAt = (m: MachineRow): string => (m.online || m.lastSeen === null ? '' : t('machines.lastSeen') + ' ' + new Date(m.lastSeen * 1000).toLocaleString());

const OS_ICON: Record<string, string> = { windows: 'i-lucide-monitor', macos: 'i-lucide-laptop', darwin: 'i-lucide-laptop', linux: 'i-lucide-server' };
</script>

<template>
  <div class="flex min-h-0 flex-col gap-2" data-machines :data-machines-context="context">
    <div v-if="switchable" class="flex items-center gap-2 text-xs text-muted">
      <PaneContext :session="session" :context="context" name="machines" :label="t('jobs.context')" @context="emit('context', $event)" />
      <span class="truncate">{{ t('machines.title') }}</span>
    </div>
    <p v-if="loading" class="text-sm text-dimmed">{{ t('machines.loading') }}</p>
    <p v-else-if="error" class="text-sm text-error" role="alert">{{ error }}</p>
    <p v-else-if="rows.length === 0" class="text-sm text-dimmed" data-machines-empty>{{ t('machines.none') }}</p>
    <p v-if="failed" class="text-sm text-error" role="alert">{{ failed }}</p>
    <section v-for="g in groups" :key="g.id" class="flex flex-col gap-1" :data-machines-group="g.id">
      <h4 class="text-xs font-medium text-muted">{{ t('machines.group.' + g.id) }} <span class="text-dimmed">{{ g.rows.length }}</span></h4>
      <ul class="flex flex-col gap-2">
        <li v-for="m in g.rows" :key="m.id" class="flex min-w-0 flex-col gap-0.5 rounded border border-default px-2 py-1.5" :data-machine="m.id">
          <div class="flex min-w-0 items-center gap-2">
            <UIcon :name="OS_ICON[m.os] ?? 'i-lucide-monitor'" class="shrink-0" :class="m.online ? 'text-success' : 'text-dimmed'" />
            <span class="min-w-0 flex-1 truncate text-sm font-medium">{{ m.name }} <span class="text-dimmed">#{{ m.id }}<template v-if="m.os"> · {{ m.os }}</template></span></span>
            <span v-if="m.status !== 'revoked'" class="shrink-0 text-xs" :class="m.online ? 'text-success' : 'text-dimmed'" :data-machine-state="m.status === 'pending' ? 'pending' : m.online ? 'online' : 'offline'">
              {{ m.status === 'pending' ? t('machines.pending') : m.online ? t('machines.online') : t('machines.offline') }}
            </span>
            <UButton v-if="m.live.includes('screen')" size="xs" variant="ghost" color="primary" icon="i-lucide-monitor-play" :title="t('machines.live.screen')" :aria-label="t('machines.live.screen') + ' ' + m.name" data-machine-look="screen" @click="looking = { id: m.id, first: 'screen' }" />
            <UButton v-if="heard(m)" size="xs" variant="ghost" color="primary" icon="i-lucide-volume-2" :title="t('machines.live.sound')" :aria-label="t('machines.live.sound') + ' ' + m.name" data-machine-look="audio" @click="looking = { id: m.id, first: 'audio' }" />
            <UButton
              v-for="a in m.can" :key="a" size="xs" variant="ghost" :color="a === 'rebind' ? 'neutral' : 'error'" :icon="ICONS[a]" :disabled="busy"
              :title="t('machines.do.' + a)" :aria-label="t('machines.do.' + a) + ' ' + m.name" :data-machine-do="a" @click="act(m, a)"
            />
          </div>
          <div v-if="asking?.id === m.id" class="flex flex-wrap items-center gap-2 text-sm" role="alertdialog" data-machine-ask>
            <span class="min-w-0 flex-1">{{ t('machines.ask.' + asking.action).replace('{name}', () => m.name) }}</span>
            <UButton size="xs" color="error" data-machine-yes @click="act(m, asking.action)">{{ t('machines.do.' + asking.action) }}</UButton>
            <UButton size="xs" color="neutral" variant="ghost" @click="asking = null">{{ t('link.cancel') }}</UButton>
          </div>
          <p v-if="seenAt(m)" class="truncate text-xs text-dimmed">{{ seenAt(m) }}</p>
          <p v-if="m.blocked" class="truncate text-xs text-warning" data-machine-blocked>{{ t('machines.blocked') }}</p>
          <p v-if="m.holder" class="truncate text-xs text-muted">{{ t('machines.holder') }}: {{ m.holder }}</p>
          <p v-if="m.folder" class="truncate text-xs text-muted" :title="m.folder" data-machine-folder>{{ t('machines.folder') }}: {{ m.folder }}</p>
          <p v-if="m.shares.length > 0 || m.skills > 0 || m.skillsWaiting > 0" class="truncate text-xs text-dimmed" data-machine-shares>
            <template v-if="m.shares.length > 0">{{ m.shares.map(s => t('machines.share.' + s)).join(', ') }}</template>
            <template v-if="m.skills > 0 || m.skillsWaiting > 0"><template v-if="m.shares.length > 0"> · </template>{{ t('machines.skills') }}: {{ m.skills }}<template v-if="m.skillsWaiting > 0">, {{ t('machines.skillsWaiting') }}: {{ m.skillsWaiting }}</template></template>
          </p>
          <p v-for="w in m.watchers" :key="w.member + w.kind" class="flex items-center gap-1 text-xs text-muted" data-machine-watcher>
            <span class="min-w-0 flex-1 truncate">{{ t('machines.watcher.' + w.kind + '.' + w.decision) }}: {{ w.name }}</span>
            <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-x" :title="t('machines.watcher.forget')" :aria-label="t('machines.watcher.forget') + ' ' + w.name" @click="forgetWatcher(m, w.member, w.kind)" />
          </p>
          <MachineLive v-if="looking?.id === m.id" :session="session" :context="context" :machine="m" :first="looking.first" @close="looking = null" />
        </li>
      </ul>
    </section>
  </div>
</template>
