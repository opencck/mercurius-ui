<script setup lang="ts">
import { computed } from 'vue';
import MessageText from '../components/MessageText.js';
import { partsOfSteps, type OpenPart, type StepPart } from '../console/steps.js';
import { t } from '../i18n.js';
import type { Step } from '../state/index.js';
import ChatStepsPart from './ChatStepsPart.vue';
import { fill } from './words.js';

// The way to an answer in the chat view: each thought of the agent with the actions it led to under it. Of a long way
// the last parts are seen and the earlier ones are one line that opens in place. What is opened lives in the feed, so a
// message scrolled away comes back as it was.
// spec: brief/client-app.md#мысли-агента (main repository)
const props = defineProps<{
  steps: Step[]; live?: boolean; opened: ReadonlySet<string>;
  openLink: (url: string) => void; resolveImage: (src: string) => string | null;
}>();
/** `open` — null: the steps of the turn, else the step to open */
const emit = defineEmits<{ open: [step: string | null]; toggle: [key: string]; part: [part: OpenPart] }>();

/** parts seen without a press */
const SHOWN = 3;
/** a thought longer than this shows its beginning: the lines, and the letters of about as many */
const LINES = 6;
const LETTERS = 480;

const parts = computed(() => partsOfSteps(props.steps));
const earlier = computed(() => (parts.value.length > SHOWN ? parts.value.slice(0, -SHOWN) : []));
const key = computed(() => 'earlier:' + (props.steps[0]?.id ?? ''));
const all = computed(() => earlier.value.length === 0 || props.opened.has(key.value));
const shown = computed(() => (all.value ? parts.value : parts.value.slice(-SHOWN)));
const words = (p: StepPart): string => p.thought?.info?.text ?? '';
const long = (p: StepPart): boolean => words(p).length > LETTERS || words(p).split('\n').length > LINES;
const whole = (p: StepPart): boolean => !long(p) || props.opened.has('thought:' + p.id);
</script>

<template>
  <div class="mb-2 space-y-2" data-chat-way>
    <button v-if="earlier.length > 0" type="button" class="text-xs text-muted hover:text-highlighted" :aria-expanded="all" data-chat-earlier @click="emit('toggle', key)">
      {{ all ? '▾' : '▸' }} {{ fill('chat.earlier', { t: earlier.filter(p => p.thought !== null).length, n: earlier.reduce((n, p) => n + p.actions.length, 0) }) }}
    </button>
    <div v-for="p in shown" :key="p.id" class="space-y-1" data-chat-part>
      <div v-if="words(p) !== ''" class="text-sm text-muted" data-chat-thought>
        <div :class="whole(p) ? '' : 'line-clamp-6'"><MessageText :text="words(p)" :open-link="openLink" :resolve-image="resolveImage" /></div>
        <button v-if="long(p)" type="button" class="text-xs hover:text-highlighted" :aria-expanded="whole(p)" data-chat-thought-more @click="emit('toggle', 'thought:' + p.id)">{{ t(whole(p) ? 'console.less' : 'chat.thoughtMore') }}</button>
      </div>
      <ChatStepsPart v-if="p.actions.length > 0" :steps="p.actions" :live="live" @open="emit('open', $event)" @part="emit('part', $event)" />
    </div>
  </div>
</template>
