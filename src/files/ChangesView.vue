<script setup lang="ts">
import type { Block, Fold } from '@opencck/mercurius-editor';
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { t } from '../i18n.js';
import { languageOfFile } from '../render/languages.js';
import { colourFile, type Token } from '../render/shiki.js';
import { beforeOf, pieceOf, splitOf, unifiedOf, type Changes, type Shown } from './changes.js';
import CodeView from './CodeView.vue';
import './words.js';

// The changes of a file over its text: one text with what was removed between its lines, or the old and the new row
// against row, scrolled together. Lines far from every change are folded. Without the whole text — the changed places
// alone, with their numbers.
// spec: brief/client-app.md#вкладка-файла-и-редактор (main repository)
const props = defineProps<{
  path: string;
  changes: Changes;
  /** the new text that the changes fit; null — it is not at hand */
  lines: readonly string[] | null;
  split: boolean;
  /** the file is there no more: the old text stands whole */
  gone?: boolean;
}>();

const before = computed(() => (props.lines === null ? null : beforeOf(props.lines, props.changes)));
/** the colours of the old text, for what is put between the lines of the new one */
const colours = shallowRef<readonly Token[][]>([]);
let stop: (() => void) | undefined;
watch([before, () => languageOfFile(props.path), () => props.split || props.gone], ([all, language, apart]) => {
  stop?.();
  colours.value = [];
  if (all !== null && !apart) {
    stop = colourFile(all, language, done => (colours.value = done));
  }
}, { immediate: true });
onBeforeUnmount(() => stop?.());

/** by the first line of the new text */
const unfolded = ref(new Set<number>());
watch(() => props.path, () => (unfolded.value = new Set()));

const coloured = (blocks: readonly Block[]): Block[] => blocks.map(b => ('space' in b ? b : { ...b, lines: b.lines.map((l) => {
  const tokens = l.no === undefined ? undefined : colours.value[l.no - 1];
  return tokens === undefined ? l : { ...l, pieces: tokens.map(p => (p.role === undefined ? { text: p.text } : { text: p.text, cls: 'm-s-' + p.role })) };
}) }));

type Side = Shown & { text: string; numberOf?: (line: number) => number | string };
const withText = (s: Shown): Side => ({ ...s, text: s.lines.join('\n') });
const pieces = computed(() => (props.lines === null ? pieceOf(props.changes) : null));
const two = computed(() => (props.lines === null || !props.split || props.gone ? null : splitOf(props.lines, props.changes)));
const one = computed((): Side | null => {
  if (pieces.value !== null) {
    return withText(pieces.value);
  }
  if (two.value !== null) {
    return null;
  }
  if (props.gone) {
    const lines = before.value!;
    return withText({ lines, tints: new Map(lines.map((_, i) => [i, 'removed'])), blocks: [], folds: [] });
  }
  return withText(unifiedOf(props.lines!, props.changes));
});
const blocks = computed(() => coloured(one.value?.blocks ?? []));
const sides = computed(() => (two.value === null ? null : { left: withText(two.value.left), right: withText(two.value.right) }));
/** the folds of a side that are still folded; both sides fold the same, in the same order */
const folds = (side: Shown): Fold[] => {
  const base = two.value?.right.folds ?? side.folds;
  return side.folds.filter((_, i) => !unfolded.value.has(base[i]!.from));
};
function unfold(side: Shown, fold: Fold): void {
  const i = side.folds.findIndex(f => f.from === fold.from);
  const at = (two.value?.right.folds ?? side.folds)[i];
  if (at !== undefined) {
    unfolded.value = new Set([...unfolded.value, at.from]);
  }
}

type View = { goTo(line: number): unknown; focus(): void; scrollTo(at: { top?: number; left?: number }): void };
const single = ref<View | null>(null);
const left = ref<View | null>(null);
const right = ref<View | null>(null);
/** the side the person is at leads, the other follows */
const leader = ref<'left' | 'right'>('right');
function follow(from: 'left' | 'right', at: { top: number; left: number }): void {
  if (leader.value === from) {
    (from === 'left' ? right : left).value?.scrollTo(at);
  }
}

const starts = computed(() => (props.gone ? [] : pieces.value?.starts ?? props.changes.parts.map(p => p.after)));
let at = -1;
watch(() => props.path, () => (at = -1));
/** Goes to the next change, or the one before; around the ends. */
function step(by: 1 | -1): void {
  const n = starts.value.length;
  if (n === 0) {
    return;
  }
  at = at === -1 && by === -1 ? n - 1 : (at + by + n) % n;
  leader.value = 'right';
  void (two.value === null ? single : right).value?.goTo(Math.min(starts.value[at]!, Math.max(0, (one.value ?? sides.value!.right).lines.length - 1)));
}
defineExpose({ step, focus: () => (two.value === null ? single : right).value?.focus() });
</script>

<template>
  <div class="flex min-h-0 flex-col" :data-changes="sides !== null ? 'split' : pieces !== null ? 'pieces' : 'unified'">
    <p v-if="pieces !== null" class="shrink-0 px-2 py-0.5 text-xs text-muted">{{ t('git.pieces') }}</p>
    <CodeView
      v-if="one !== null" ref="single" class="min-h-0 flex-1" :text="one.text" :path="path" :tints="one.tints" :blocks="blocks" :folds="folds(one)" :number-of="pieces?.numberOf ?? null"
      @unfold="unfold(one, $event)"
    />
    <div v-else-if="sides !== null" class="flex min-h-0 flex-1">
      <div class="flex w-1/2 min-w-0 flex-col border-e border-default" @pointerenter="leader = 'left'" @pointerdown="leader = 'left'" @focusin="leader = 'left'">
        <p class="shrink-0 px-2 text-xs text-muted">{{ t('git.before') }}</p>
        <CodeView ref="left" class="min-h-0 flex-1" :text="sides.left.text" :path="path" :tints="sides.left.tints" :blocks="sides.left.blocks" :folds="folds(sides.left)" @unfold="unfold(sides.left, $event)" @scroll="follow('left', $event)" />
      </div>
      <div class="flex w-1/2 min-w-0 flex-col" @pointerenter="leader = 'right'" @pointerdown="leader = 'right'" @focusin="leader = 'right'">
        <p class="shrink-0 px-2 text-xs text-muted">{{ t('git.after') }}</p>
        <CodeView ref="right" class="min-h-0 flex-1" :text="sides.right.text" :path="path" :tints="sides.right.tints" :blocks="sides.right.blocks" :folds="folds(sides.right)" @unfold="unfold(sides.right, $event)" @scroll="follow('right', $event)" />
      </div>
    </div>
  </div>
</template>
