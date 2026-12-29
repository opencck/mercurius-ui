<script setup lang="ts">
import { computed } from 'vue';
import { MAX_LANES, type LaneRow } from './lanes.js';

// The lines of branches in one row of the list of commits. A screen reader is not told of them: a merge is named in words.
// spec: brief/client-app.md#ветки-и-сравнение (main repository)
const props = defineProps<{ row: LaneRow; width: number; merge: boolean }>();

/** px */
const STEP = 12;
const COLOURS = 6;
const x = (lane: number): number => (Math.min(lane, MAX_LANES - 1) + 0.5) * STEP;
/** down the row, 100 high whatever its height is */
const lines = computed(() => {
  const { at, into, past, out } = props.row;
  const bend = (a: number, b: number, from: number, to: number): string => `M${x(a)} ${from}C${x(a)} ${(from + to) / 2} ${x(b)} ${(from + to) / 2} ${x(b)} ${to}`;
  return [
    ...past.map(i => ({ key: 'p' + i, lane: i, d: `M${x(i)} 0V100` })),
    ...into.map(i => ({ key: 'i' + i, lane: i, d: bend(i, at, 0, 50) })),
    ...out.map(i => ({ key: 'o' + i, lane: i, d: bend(at, i, 50, 100) })),
  ];
});
</script>

<template>
  <span class="m-lanes" :style="{ width: width * STEP + 'px' }" aria-hidden="true" :data-lane="row.at">
    <svg :viewBox="`0 0 ${width * STEP} 100`" preserveAspectRatio="none"><path v-for="l in lines" :key="l.key" :d="l.d" :class="'m-lane-' + l.lane % COLOURS" /></svg>
    <span class="m-lane-dot" :class="['m-lane-' + row.at % COLOURS, { 'm-lane-merge': merge }]" :style="{ left: x(row.at) + 'px' }" />
  </span>
</template>
