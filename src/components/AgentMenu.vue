<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import UButton from '@nuxt/ui/components/Button.vue';
import UDropdownMenu from '@nuxt/ui/components/DropdownMenu.vue';
import ConfirmDialog from '../chat/ConfirmDialog.vue';
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import './agent-words.js';

// The agents of this device (several on the desktop): the one connected now in the header, a menu to switch to
// another, to add one and to forget the one shown. Each agent has its own device key; switching closes one link and
// opens the other.
// spec: brief/client-app.md#носители-и-возможности (main repository) — several agents
export type AgentEntry = { id: string; title: string; server: string };

const props = defineProps<{ agents: AgentEntry[]; current: string | null }>();
const emit = defineEmits<{ select: [id: string]; add: []; forget: [id: string] }>();

const shown = computed(() => props.agents.find(a => a.id === props.current) ?? null);
const label = (a: AgentEntry): string => (a.title !== '' ? a.title : a.server.replace(/^https:\/\//, ''));
// forgetting asks first; the question is about the agent on screen and goes away with it
// spec: brief/client-app.md#выход-из-приложения (main repository)
const asking = ref(false);
watch(() => props.current, () => {
  asking.value = false;
});
function forget(): void {
  asking.value = false;
  if (shown.value !== null) {
    emit('forget', shown.value.id);
  }
}
const items = computed(() => [
  props.agents.map(a => ({
    label: label(a),
    icon: a.id === props.current ? 'i-lucide-check' : 'i-lucide-server',
    onSelect: () => {
      if (a.id !== props.current) {
        emit('select', a.id);
      }
    },
  })),
  [
    { label: t('agents.add'), icon: 'i-lucide-plus', onSelect: () => emit('add') },
    ...(shown.value === null ? [] : [{ label: t('agents.forget'), icon: 'i-lucide-trash-2', color: 'error' as const, onSelect: () => { asking.value = true; } }]),
  ],
]);
</script>

<template>
  <UDropdownMenu :items="items">
    <UButton size="sm" color="neutral" variant="ghost" trailing-icon="i-lucide-chevrons-up-down" class="min-w-0 max-w-64" :title="shown?.server ?? ''" data-agent-menu>
      <span class="truncate">{{ shown === null ? t('agents.none') : label(shown) }}</span>
    </UButton>
  </UDropdownMenu>
  <ConfirmDialog
    :open="asking && shown !== null"
    :title="t('agents.forget')"
    :text="fill('agents.leaveText', { name: shown === null ? '' : label(shown) })"
    :action="t('agents.forgetAction')"
    danger
    @confirm="forget"
    @cancel="asking = false"
  />
</template>
