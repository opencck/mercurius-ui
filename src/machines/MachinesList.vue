<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import { onMounted, ref, watch } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import PaneContext from '../panes/PaneContext.vue';
import type { MachineRow } from '../protocol/index.js';
import './words.js';

// The machines of one context: the member's own, those of a project, or all outside projects for the owner of the
// agent. A row says whether the machine is on the line, what it shares, its default folder (only to its holder) and
// how many of its skills a run here gets and how many wait. The list only reads: machines are connected and revoked
// as before. With `switchable` the list has a switch of the context — the panel of the console.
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
    <ul class="flex flex-col gap-2">
      <li v-for="m in rows" :key="m.id" class="flex min-w-0 flex-col gap-0.5 rounded border border-default px-2 py-1.5" :data-machine="m.id">
        <div class="flex min-w-0 items-center gap-2">
          <UIcon :name="OS_ICON[m.os] ?? 'i-lucide-monitor'" class="shrink-0" :class="m.online ? 'text-success' : 'text-dimmed'" />
          <span class="min-w-0 flex-1 truncate text-sm font-medium">{{ m.name }} <span class="text-dimmed">#{{ m.id }} · {{ m.os }}</span></span>
          <span class="shrink-0 text-xs" :class="m.online ? 'text-success' : 'text-dimmed'" :data-machine-state="m.status === 'pending' ? 'pending' : m.online ? 'online' : 'offline'">
            {{ m.status === 'pending' ? t('machines.pending') : m.online ? t('machines.online') : t('machines.offline') }}
          </span>
        </div>
        <p v-if="m.holder" class="truncate text-xs text-muted">{{ t('machines.holder') }}: {{ m.holder }}</p>
        <p v-if="m.folder" class="truncate text-xs text-muted" :title="m.folder" data-machine-folder>{{ t('machines.folder') }}: {{ m.folder }}</p>
        <p v-if="m.shares.length > 0 || m.skills > 0 || m.skillsWaiting > 0" class="truncate text-xs text-dimmed" data-machine-shares>
          <template v-if="m.shares.length > 0">{{ m.shares.map(s => t('machines.share.' + s)).join(', ') }}</template>
          <template v-if="m.skills > 0 || m.skillsWaiting > 0"><template v-if="m.shares.length > 0"> · </template>{{ t('machines.skills') }}: {{ m.skills }}<template v-if="m.skillsWaiting > 0">, {{ t('machines.skillsWaiting') }}: {{ m.skillsWaiting }}</template></template>
        </p>
      </li>
    </ul>
  </div>
</template>
