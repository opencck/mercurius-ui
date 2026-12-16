<script setup lang="ts">
import { computed } from 'vue';
import { fill } from '../chat/words.js';
import type { Step } from '../state/index.js';
import { callOf, stepRows } from './steps.js';
import './words.js';

// The steps of a turn as lines `● name(target)`, the dot telling how a step went; several finished ones in a row as
// one quiet line that opens on a press.
// spec: brief/client-app.md#шаги-в-консоли (main repository)
// ref: references/hermes-agent/ui-tui/src/lib/text.ts@e96221fa:L170-L207 — строка инструмента `Имя(цель)`; отступление: итог — цветом точки, без времени
const props = defineProps<{ steps: Step[]; /** the turn goes on */ live?: boolean; /** the lines opened, by the id of their first step */ opened: ReadonlySet<string> }>();
const emit = defineEmits<{ toggle: [id: string] }>();

const rows = computed(() => stepRows(props.steps, props.live === true));
const dot = (s: Step): string => (s.state === 'running' ? 'm-dot-running m-star' : s.state === 'failed' ? 'm-dot-failed' : 'm-dot-ok');
</script>

<template>
  <div data-console-steps>
    <template v-for="r in rows" :key="r.kind === 'fold' ? 'f' + r.id : r.step.id">
      <template v-if="r.kind === 'fold'">
        <button type="button" class="m-line m-quiet m-press w-full" :aria-expanded="opened.has(r.id)" :data-console-fold="r.id" @click.stop="emit('toggle', r.id)">
          <span>{{ opened.has(r.id) ? '▾' : '▸' }}</span><span>{{ fill('console.steps', { n: r.steps.length }) }}</span>
        </button>
        <template v-if="opened.has(r.id)">
          <p v-for="s in r.steps" :key="s.id" class="m-line m-quiet" data-console-step :data-state="s.state"><span :class="dot(s)">●</span><span class="truncate" :title="s.title">{{ s.title }}</span></p>
        </template>
      </template>
      <p v-else class="m-line" data-console-step :data-state="r.step.state">
        <span :class="dot(r.step)">●</span>
        <span class="truncate" :title="r.step.title"><template v-if="callOf(r.step.title) !== null"><span class="m-strong">{{ callOf(r.step.title)!.name }}</span>({{ callOf(r.step.title)!.target }})</template><template v-else>{{ r.step.title }}</template></span>
      </p>
    </template>
  </div>
</template>
