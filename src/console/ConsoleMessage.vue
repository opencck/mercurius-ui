<script setup lang="ts">
import { computed } from 'vue';
import type { Images } from '../app/images.js';
import { partsOf } from '../app/parts.js';
import { AGENT_NAME } from '../app/session.js';
import { fill } from '../chat/words.js';
import MessageText from '../components/MessageText.js';
import CodeBlock from '../render/CodeBlock.js';
import { prettyJson } from '../render/json.js';
import { t } from '../i18n.js';
import type { ChatMessage, FileRef, StepDetail } from '../protocol/index.js';
import type { Step } from '../state/index.js';
import ConsoleAttachment from './ConsoleAttachment.vue';
import ConsoleSteps from './ConsoleSteps.vue';
import type { OpenPart } from './steps.js';
import './words.js';

// One message as lines of the console: what a person typed on a grey bar after `›` (the name before it when it is not
// the member), an answer after a white dot with the steps of its turn above, the files as lines, the buttons of a card
// as numbered choices. What is opened lives in the pane: a line scrolled away comes back as it was.
// spec: brief/client-app.md#вид-консоль (main repository)
const props = defineProps<{
  message: ChatMessage;
  chat: string;
  mine: boolean;
  group: boolean;
  steps: Step[];
  /** reads what is behind a step; null — nothing to show */
  detailOf: (step: number) => Promise<StepDetail | null>;
  /** the message it answers, when it is loaded */
  replied: ChatMessage | null;
  /** it answers the line right above: that is seen without words */
  follows: boolean;
  /** the cards of this chat are the member's to answer */
  cards: boolean;
  /** the choices may be taken now (the link is up) */
  canPress: boolean;
  /** the number typed for a choice, not confirmed yet */
  picked: number | null;
  opened: ReadonlySet<string>;
  /** what is opened of the steps, one set for the whole pane: a step moves from the tail to its message */
  openedSteps: ReadonlySet<string>;
  images?: Images | undefined;
  openLink: (url: string) => void;
  resolveImage: (src: string) => string | null;
  download?: ((chat: string, file: FileRef) => void) | null | undefined;
}>();
const emit = defineEmits<{ toggle: [key: string]; toggleStep: [key: string]; press: [data: string]; view: [file: FileRef]; whole: [step: string]; part: [part: OpenPart] }>();

/** lines of an answer beyond this fold */
const LINES_SHOWN = 60;

const parts = computed(() => partsOf(props.message));
const person = computed(() => props.message.author === 'person');
// spec: brief/client-app.md#json-в-ленте (main repository) — what a person sent as JSON is a block of it
const json = computed(() => (person.value ? prettyJson(props.message.text) : null));
const lines = computed(() => props.message.text.split('\n'));
const whole = computed(() => lines.value.length <= LINES_SHOWN || props.opened.has('text'));
const text = computed(() => (whole.value ? props.message.text : lines.value.slice(0, LINES_SHOWN).join('\n')));
const short = (s: string): string => {
  const one = s.replace(/\s+/g, ' ').trim();
  return one.length > 100 ? one.slice(0, 100) + '…' : one;
};
/** The number of a choice counted through all the rows of a card. */
const number = (rows: { text: string }[][], r: number, j: number): number => rows.slice(0, r).reduce((n, row) => n + row.length, 0) + j + 1;
</script>

<template>
  <div class="space-y-1">
    <ConsoleSteps v-if="steps.length > 0" :steps="steps" :opened="openedSteps" :detail-of="detailOf" :open-link="openLink" :resolve-image="resolveImage" @toggle="emit('toggleStep', $event)" @whole="emit('whole', $event)" @part="emit('part', $event)" />
    <template v-for="(p, i) in parts" :key="i">
      <p v-if="p.kind === 'reply' && (!follows || p.quote !== null)" class="m-line m-quiet" data-console-reply><span>↳</span><span class="truncate">{{ short(p.quote ?? replied?.text ?? '…') }}</span></p>
      <p v-else-if="p.kind === 'text' && person" class="m-request flex gap-2 px-1" :class="mine ? '' : 'm-request-other'" data-console-request>
        <span class="shrink-0 select-none"><span v-if="!mine" class="m-strong mr-[1ch]">{{ message.name }}</span>›</span>
        <span class="min-w-0"><CodeBlock v-if="json !== null" :text="json" lang="json" /><template v-else>{{ p.text }}</template></span>
      </p>
      <div v-else-if="p.kind === 'text'" class="m-line" data-console-answer>
        <span class="m-dot">●</span>
        <div class="min-w-0">
          <p v-if="group && message.name !== '' && message.name !== AGENT_NAME" class="m-quiet">{{ message.name }}</p>
          <MessageText :text="text" :open-link="openLink" :resolve-image="resolveImage" />
          <button v-if="lines.length > LINES_SHOWN" type="button" class="m-quiet m-press" data-console-more @click.stop="emit('toggle', 'text')">
            {{ whole ? t('console.less') : fill('console.more', { n: lines.length }) }}
          </button>
        </div>
      </div>
      <ConsoleAttachment
        v-else-if="p.kind === 'media'" :chat="chat" :file="p.file" :media="p.media" :images="images" :download="download" :pinned="opened.has('file' + p.index)"
        @toggle="emit('toggle', 'file' + p.index)" @view="emit('view', $event)"
      />
      <div v-else-if="p.kind === 'buttons' && cards" class="m-line m-system" data-console-card>
        <span />
        <div class="flex flex-wrap gap-x-4">
          <template v-for="(row, r) in p.rows" :key="r">
            <button
              v-for="(b, j) in row" :key="j" type="button" class="m-press disabled:opacity-50" :disabled="!canPress" :class="picked === number(p.rows, r, j) ? 'bg-accented m-strong' : ''"
              :aria-pressed="picked === number(p.rows, r, j)" data-console-choice @click.stop="emit('press', b.data)"
            >
              [{{ number(p.rows, r, j) }}] {{ b.text }}
            </button>
          </template>
          <span v-if="picked !== null" class="m-dim" data-console-confirm>{{ t('console.confirmChoice') }}</span>
        </div>
      </div>
    </template>
  </div>
</template>
