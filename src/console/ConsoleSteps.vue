<script setup lang="ts">
import { computed } from 'vue';
import type { StepDetail } from '../protocol/index.js';
import { isThought, type Step } from '../state/index.js';
import MessageText from '../components/MessageText.js';
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import ConsoleStepDetail from './ConsoleStepDetail.vue';
import { namedOf, outcomeOf, partState, stepRows, summaryOf, type OpenPart } from './steps.js';
import './words.js';

// The steps of a turn as lines `● name(target)`, the dot telling how a step went, under it `⎿` with the outcome and
// what is behind it: the changed lines of a file, the beginning of an output. Several finished steps in a row that
// only looked around are one quiet line that opens on a press. What the agent wrote between its actions stands between
// them, after a dim dot.
// spec: brief/client-app.md#шаги-в-консоли (main repository)
// ref: references/hermes-agent/ui-tui/src/lib/text.ts@e96221fa:L170-L207 — строка инструмента `Имя(цель)`; отступление: итог — цветом точки и строкой под ней
const props = defineProps<{
  steps: Step[];
  /** the turn goes on */
  live?: boolean;
  /** the lines opened, by the id of their first step */
  opened: ReadonlySet<string>;
  detailOf: (step: number) => Promise<StepDetail | null>;
  openLink?: ((url: string) => void) | undefined;
  resolveImage?: ((src: string) => string | null) | undefined;
}>();
/** `whole` — the rest of what is behind a step is asked for */
/** `part` — the run of a subagent is opened */
const emit = defineEmits<{ toggle: [id: string]; whole: [step: string]; part: [part: OpenPart] }>();

const rows = computed(() => stepRows(props.steps, props.live === true));
const dot = (s: Step): string => (s.state === 'running' ? 'm-dot-running m-star' : s.state === 'failed' ? 'm-dot-failed' : 'm-dot-ok');
const call = namedOf;
const outcome = outcomeOf;
/** lines of a thought shown before it is asked for whole */
const THOUGHT_LINES = 12;
const linesOf = (s: Step): string[] => (s.info?.text ?? '').split('\n');
const whole = (s: Step): boolean => linesOf(s).length <= THOUGHT_LINES || props.opened.has('thought:' + s.id);
</script>

<template>
  <div data-console-steps>
    <template v-for="r in rows" :key="r.kind === 'fold' ? 'f' + r.id : r.step.id">
      <template v-if="r.kind === 'fold'">
        <button type="button" class="m-line m-quiet m-press w-full" :aria-expanded="opened.has(r.id)" :data-console-fold="r.id" @click.stop="emit('toggle', r.id)">
          <span>{{ opened.has(r.id) ? '▾' : '▸' }}</span><span>{{ summaryOf(r.steps) }}</span>
        </button>
      </template>
      <template v-for="s in r.kind === 'step' ? [r.step] : opened.has(r.id) ? r.steps : []" :key="s.id">
        <!-- spec: brief/client-app.md#мысли-агента (main repository) -->
        <div v-if="isThought(s)" class="m-line py-1" data-console-thought>
          <span class="m-dim">●</span>
          <div class="min-w-0">
            <MessageText :text="whole(s) ? s.info!.text ?? '' : linesOf(s).slice(0, THOUGHT_LINES).join('\n')" :open-link="openLink" :resolve-image="resolveImage" />
            <button v-if="linesOf(s).length > THOUGHT_LINES" type="button" class="m-quiet m-press" data-console-thought-more @click.stop="emit('toggle', 'thought:' + s.id)">
              {{ whole(s) ? t('console.less') : fill('console.more', { n: linesOf(s).length }) }}
            </button>
          </div>
        </div>
        <template v-else>
          <p class="m-line" :class="r.kind === 'fold' ? 'm-quiet' : ''" data-console-step :data-state="s.state">
            <span :class="dot(s)">●</span>
            <span class="truncate" :title="s.title">
              <template v-if="call(s) !== null"><span class="m-strong">{{ call(s)!.name }}</span><template v-if="call(s)!.target !== ''">({{ call(s)!.target }})</template></template>
              <template v-else>{{ s.title }}</template>
            </span>
          </p>
          <p v-if="outcome(s) !== ''" class="m-line" :class="s.state === 'failed' ? 'm-failed' : 'm-quiet'" data-console-outcome><span class="m-dim">⎿</span><span class="break-words">{{ outcome(s) }}</span></p>
          <!-- spec: brief/client-app.md#ход-субагента (main repository) -->
          <component
            :is="p.run === null ? 'p' : 'button'" v-for="(p, i) in s.info?.parts ?? []" :key="i" :type="p.run === null ? undefined : 'button'" class="m-line w-full text-start" :class="p.run === null ? '' : 'm-press'"
            :title="p.goal || undefined" :data-console-part="p.state" @click.stop="p.run !== null && emit('part', { run: p.run, goal: p.goal })"
          >
            <span class="m-dim">⎿</span>
            <span class="flex min-w-0 gap-[1ch]">
              <span class="shrink-0" :class="p.state === 'running' ? 'm-dot-running m-star' : p.state === 'done' ? 'm-dot-ok' : p.state === 'waiting' ? 'm-dim' : 'm-dot-failed'">{{ p.state === 'running' ? '✻' : '●' }}</span>
              <span class="min-w-0 truncate">{{ p.goal || String(i + 1) }}</span><span class="m-quiet shrink-0">· {{ partState(p) }}</span>
            </span>
          </component>
          <ConsoleStepDetail v-if="s.info?.detail != null" :key="s.info.detail" :number="s.info.detail" :detail-of="detailOf" @whole="emit('whole', s.id)" />
        </template>
      </template>
    </template>
  </div>
</template>
