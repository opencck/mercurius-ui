<script setup lang="ts">
import { computed } from 'vue';
import { t } from '../i18n.js';
import type { StepDetail } from '../protocol/index.js';
import type { Step } from '../state/index.js';
import ConsoleStepDetail from './ConsoleStepDetail.vue';
import { callOf, stepRows, summaryOf } from './steps.js';
import './words.js';

// The steps of a turn as lines `● name(target)`, the dot telling how a step went, under it `⎿` with the outcome and
// what is behind it: the changed lines of a file, the beginning of an output. Several finished steps in a row that
// only looked around are one quiet line that opens on a press.
// spec: brief/client-app.md#шаги-в-консоли (main repository)
// ref: references/hermes-agent/ui-tui/src/lib/text.ts@e96221fa:L170-L207 — строка инструмента `Имя(цель)`; отступление: итог — цветом точки и строкой под ней
const props = defineProps<{
  steps: Step[];
  /** the turn goes on */
  live?: boolean;
  /** the lines opened, by the id of their first step */
  opened: ReadonlySet<string>;
  detailOf: (step: number) => Promise<StepDetail | null>;
}>();
const emit = defineEmits<{ toggle: [id: string] }>();

const rows = computed(() => stepRows(props.steps, props.live === true));
const dot = (s: Step): string => (s.state === 'running' ? 'm-dot-running m-star' : s.state === 'failed' ? 'm-dot-failed' : 'm-dot-ok');
/** The name and the target of a step: as the server tells them, else read out of the title. */
const call = (s: Step): { name: string; target: string } | null => (s.info !== undefined ? { name: s.info.tool, target: s.info.target } : callOf(s.title));
const outcome = (s: Step): string => [s.info?.note, s.state === 'failed' ? s.info?.reason : '', s.info?.approved === true ? t('console.allowed') : ''].filter(Boolean).join(' · ');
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
        <p class="m-line" :class="r.kind === 'fold' ? 'm-quiet' : ''" data-console-step :data-state="s.state">
          <span :class="dot(s)">●</span>
          <span class="truncate" :title="s.title">
            <template v-if="call(s) !== null"><span class="m-strong">{{ call(s)!.name }}</span><template v-if="call(s)!.target !== ''">({{ call(s)!.target }})</template></template>
            <template v-else>{{ s.title }}</template>
          </span>
        </p>
        <p v-if="outcome(s) !== ''" class="m-line" :class="s.state === 'failed' ? 'm-failed' : 'm-quiet'" data-console-outcome><span class="m-dim">⎿</span><span class="break-words">{{ outcome(s) }}</span></p>
        <ConsoleStepDetail v-if="s.info?.detail != null" :key="s.info.detail" :number="s.info.detail" :detail-of="detailOf" />
      </template>
    </template>
  </div>
</template>
