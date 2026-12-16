<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed } from 'vue';
import { namedOf, outcomeOf, summaryOf } from '../console/steps.js';
import type { Step } from '../state/index.js';
import '../viewer/words.js';
import { fill } from './words.js';

// The steps of a turn in the chat view: one line that counts them, and a card for each that changed something, went out,
// failed or was allowed by somebody. What is behind them opens in the viewer panel: a card reads nothing by itself and
// never changes its height.
// spec: brief/client-app.md#карточки-шагов-в-чате (main repository)
const props = defineProps<{ steps: Step[]; live?: boolean }>();
/** null — the steps of the turn, else the step to open */
const emit = defineEmits<{ open: [step: string | null] }>();

const CARDS = 5;
const ICONS: Readonly<Record<string, string>> = {
  read: 'i-lucide-file-text', search: 'i-lucide-search', edit: 'i-lucide-file-pen-line', command: 'i-lucide-square-terminal', send: 'i-lucide-send', delegate: 'i-lucide-users',
};
const failed = computed(() => props.steps.filter(s => s.state === 'failed').length);
const running = computed(() => (props.live === true ? props.steps.findLast(s => s.state === 'running') ?? null : null));
const text = (s: Step): string => {
  const call = namedOf(s);
  return call === null ? s.title : call.target === '' ? call.name : `${call.name}(${call.target})`;
};
const summary = computed(() => (running.value === null ? summaryOf(props.steps) : `${text(running.value)} · ${fill('steps', { n: props.steps.length })}`));
const told = computed(() => props.steps.filter(s => s.info !== undefined && s.state !== 'running' && (!s.info.fold || s.state === 'failed')));
</script>

<template>
  <div class="mb-2 space-y-1 text-xs" data-chat-steps>
    <button type="button" class="flex max-w-full items-center gap-1.5 rounded text-muted hover:text-highlighted" data-chat-steps-summary @click="emit('open', null)">
      <UIcon :name="running !== null ? 'i-lucide-loader-circle' : 'i-lucide-list-checks'" class="shrink-0" :class="running !== null ? 'animate-spin' : ''" />
      <span class="truncate">{{ summary }}</span>
      <span v-if="failed > 0" class="shrink-0 text-error" data-chat-steps-failed>· {{ fill('chat.failed', { n: failed }) }}</span>
      <UIcon name="i-lucide-chevron-right" class="shrink-0" />
    </button>
    <button
      v-for="s in told.slice(0, CARDS)" :key="s.id" type="button" class="flex w-full min-w-0 items-center gap-1.5 rounded border border-default bg-default px-2 py-1 text-start hover:border-accented hover:bg-accented"
      :title="text(s)" :data-chat-step="s.id" :data-state="s.state" @click="emit('open', s.id)"
    >
      <UIcon :name="s.state === 'failed' ? 'i-lucide-circle-x' : ICONS[s.info!.kind] ?? 'i-lucide-wrench'" class="shrink-0" :class="s.state === 'failed' ? 'text-error' : 'text-muted'" />
      <span class="min-w-0 truncate font-mono">{{ text(s) }}</span>
      <span v-if="outcomeOf(s) !== ''" class="ms-auto max-w-[50%] shrink-0 truncate" :class="s.state === 'failed' ? 'text-error' : 'text-muted'">{{ outcomeOf(s) }}</span>
    </button>
    <button v-if="told.length > CARDS" type="button" class="text-muted hover:text-highlighted" data-chat-steps-more @click="emit('open', null)">{{ fill('chat.moreSteps', { n: told.length - CARDS }) }}</button>
  </div>
</template>
