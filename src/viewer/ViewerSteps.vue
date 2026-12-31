<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import ConsoleStepDetail from '../console/ConsoleStepDetail.vue';
import { namedOf, outcomeOf } from '../console/steps.js';
import { t } from '../i18n.js';
import type { StepDetail } from '../protocol/index.js';
import MessageText from '../components/MessageText.js';
import { isThought, type Step } from '../state/index.js';
import './words.js';

// Every step of a turn, none folded away: a press opens what is behind it, whole. The arrows (and j, k) go from step to
// step; what the agent wrote between them stands between them, whole. What the member may not see is told in words, the same as what is no longer kept.
// spec: brief/client-app.md#панель-просмотра (main repository)
const props = defineProps<{ steps: Step[]; focus: string | null; detailOf: (step: number) => Promise<StepDetail | null>; openLink?: ((url: string) => void) | undefined }>();

const list = ref<HTMLElement | null>(null);
/** opened by hand or by the view; a step that changed something is open from the start when none was named */
const opened = ref<Record<string, boolean>>({});
const none = ref<Record<string, boolean>>({});
const has = (s: Step): boolean => s.info?.detail != null;
const isOpen = (s: Step): boolean => has(s) && (opened.value[s.id] ?? (props.focus === null && s.info?.fold === false));
const dot = (s: Step): string => (s.state === 'running' ? 'm-dot-running m-star' : s.state === 'failed' ? 'm-dot-failed' : 'm-dot-ok');
const lines = (): HTMLElement[] => [...(list.value?.querySelectorAll<HTMLElement>('[data-viewer-step]') ?? [])];
const failed = computed(() => props.steps.filter(s => s.state === 'failed').length);

/**
 * Brings a line into the panel by scrolling the panel alone: scrollIntoView scrolls every box above it too, and moved
 * the whole screen of the consoles under the header of the app, with the button that closes the panel.
 */
function bring(line: HTMLElement | undefined, where: 'top' | 'near'): void {
  const box = line?.closest<HTMLElement>('[data-viewer-scroll]') ?? null;
  if (line === undefined || box === null) {
    return;
  }
  const [l, b] = [line.getBoundingClientRect(), box.getBoundingClientRect()];
  if (where === 'top' || l.top < b.top) {
    box.scrollTop += l.top - b.top;
  } else if (l.bottom > b.bottom) {
    box.scrollTop += l.bottom - b.bottom;
  }
}

async function show(id: string | null): Promise<void> {
  if (id === null) {
    return;
  }
  opened.value = { ...opened.value, [id]: true };
  await nextTick();
  const line = lines().find(l => l.dataset.viewerStep === id);
  line?.focus({ preventScroll: true });
  bring(line, 'top');
}
/** The step the panel was opened for stands at the top once there is something under it to scroll. */
function settle(id: string): void {
  if (id === props.focus) {
    bring(lines().find(l => l.dataset.viewerStep === id), 'top');
  }
}
onMounted(() => void show(props.focus));
watch(() => props.focus, id => void show(id));

function onKey(e: KeyboardEvent): void {
  const by = e.key === 'ArrowDown' || e.key === 'j' ? 1 : e.key === 'ArrowUp' || e.key === 'k' ? -1 : 0;
  if (by === 0 || e.ctrlKey || e.metaKey || e.altKey) {
    return;
  }
  const all = lines();
  const at = all.indexOf(document.activeElement as HTMLElement);
  const next = all[at === -1 ? (by === 1 ? 0 : all.length - 1) : at + by];
  if (next !== undefined) {
    next.focus({ preventScroll: true });
    bring(next, 'near');
  }
  e.preventDefault();
}
defineExpose({ onKey });
</script>

<template>
  <div ref="list" class="space-y-1 p-3" data-viewer-steps :data-failed="failed">
    <p v-if="steps.length === 0" class="m-quiet">{{ t('viewer.nothing') }}</p>
    <div v-for="s in steps" :key="s.id">
      <div v-if="isThought(s)" class="m-line py-1" data-viewer-thought><span class="m-dim">●</span><MessageText :text="s.info!.text ?? ''" :open-link="openLink" class="min-w-0" /></div>
      <!-- spec: brief/client-app.md#ход-субагента (main repository) — how a subagent answered -->
      <div v-else-if="s.info?.kind === 'report'" class="mt-2 border-t border-default pt-2" data-viewer-report>
        <p class="m-quiet" :class="s.state === 'failed' ? 'm-failed' : ''">{{ t('viewer.report') }}</p>
        <MessageText :text="s.info.text ?? ''" :open-link="openLink" class="min-w-0" />
      </div>
      <component
        :is="has(s) ? 'button' : 'p'" v-else :type="has(s) ? 'button' : undefined" :tabindex="has(s) ? undefined : -1" class="m-line w-full text-start" :class="has(s) ? 'm-press' : ''"
        :aria-expanded="has(s) ? isOpen(s) : undefined" :data-viewer-step="s.id" :data-state="s.state" @click="has(s) && (opened = { ...opened, [s.id]: !isOpen(s) })"
      >
        <span :class="dot(s)">●</span>
        <span class="min-w-0 break-words">
          <template v-if="namedOf(s) !== null"><span class="m-strong">{{ namedOf(s)!.name }}</span><template v-if="namedOf(s)!.target !== ''">({{ namedOf(s)!.target }})</template></template>
          <template v-else>{{ s.title }}</template>
          <span v-if="has(s)" class="m-dim"> {{ isOpen(s) ? '▾' : '▸' }}</span>
        </span>
      </component>
      <p v-if="!isThought(s) && s.info?.kind !== 'report' && outcomeOf(s) !== ''" class="m-line" :class="s.state === 'failed' ? 'm-failed' : 'm-quiet'"><span class="m-dim">⎿</span><span class="break-words">{{ outcomeOf(s) }}</span></p>
      <template v-if="isOpen(s)">
        <ConsoleStepDetail :key="s.info!.detail!" :number="s.info!.detail!" :detail-of="detailOf" all @none="none = { ...none, [s.id]: true }" @shown="settle(s.id)" />
        <p v-if="none[s.id] === true" class="m-line m-dim" data-viewer-none><span /><span>{{ t('viewer.noDetails') }}</span></p>
      </template>
    </div>
  </div>
</template>
