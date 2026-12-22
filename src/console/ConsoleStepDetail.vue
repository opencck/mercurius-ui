<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef } from 'vue';
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import type { StepDetail, StepFile } from '../protocol/index.js';
import CodeBlock from '../render/CodeBlock.js';
import DiffBlock from '../render/DiffBlock.js';
import { prettyJson } from '../render/json.js';
import { languageOfFile } from '../render/languages.js';
import { OPEN_WHOLE } from '../render/whole.js';
import '../viewer/words.js';
import './words.js';

// What is behind the line of a step, read when the line comes near the screen: the changed lines of each file (a new
// one — its beginning as code), what a command printed first. Nothing to see — nothing is drawn, and nothing is said:
// the line of the step stays as it is for everybody.
// spec: brief/client-app.md#подробности-шага (main repository)
const props = defineProps<{
  number: number;
  detailOf: (step: number) => Promise<StepDetail | null>;
  /** everything the server keeps is drawn: every line, the end of an output (the viewer panel) */
  all?: boolean;
}>();
/** the rest is asked for: it opens in the viewer panel; `none` — there was nothing to show */
/** `shown` — what was read is drawn: the step has its height */
const emit = defineEmits<{ whole: []; none: []; shown: [] }>();

/** lines of a file shown before "… +N lines" */
const SHOWN = props.all === true ? Infinity : 10;
provide(OPEN_WHOLE, props.all === true ? null : { open: () => emit('whole'), word: 'code.more', all: false });

const root = ref<HTMLElement | null>(null);
const detail = shallowRef<StepDetail | null>(null);
let alive = true;
let observer: IntersectionObserver | null = null;

async function read(): Promise<void> {
  const got = await props.detailOf(props.number);
  if (alive) {
    detail.value = got;
    if (got === null) {
      emit('none');
    } else {
      void nextTick(() => emit('shown'));
    }
  }
}
onMounted(() => {
  if (typeof IntersectionObserver === 'undefined' || root.value === null) {
    void read();
    return;
  }
  observer = new IntersectionObserver((entries) => {
    if (entries.some(e => e.isIntersecting)) {
      observer?.disconnect();
      observer = null;
      void read();
    }
  }, { rootMargin: '300px' });
  observer.observe(root.value);
});
onBeforeUnmount(() => {
  alive = false;
  observer?.disconnect();
});

const codeOf = (f: StepFile): string => f.lines.map(l => l.text).join('\n');
// spec: brief/client-app.md#json-в-ленте (main repository) — an output read whole that is JSON is a block of it
const json = computed(() => {
  const d = detail.value;
  return d === null || d.output.length === 0 || d.total > d.output.length ? null : prettyJson(d.output.join('\n'));
});
/** lines of an output between its beginning and its end that are kept nowhere */
const skipped = (d: StepDetail): number => d.total - d.output.length - (d.tail?.length ?? 0);
const counts = (f: StepFile): string => (f.added === null ? '' : `+${String(f.added)} −${String(f.removed ?? 0)}`);
</script>

<template>
  <!-- a block of one line of height before it is read: the feed knows it is there -->
  <div ref="root" class="m-line min-h-px" :data-console-detail="number">
    <span />
    <div v-if="detail !== null" class="min-w-0">
      <div v-for="(f, i) in detail.files" :key="i" data-console-change>
        <p v-if="detail.files.length > 1 || f.lines.length === 0" class="m-quiet break-all"><span class="m-md-code-inline">{{ f.path }}</span> {{ counts(f) }}<span v-if="f.lines.length === 0" class="ms-[1ch]">{{ t('console.hidden') }}</span></p>
        <CodeBlock v-if="f.isNew && f.lines.length > 0" :text="codeOf(f)" :lang="languageOfFile(f.path)" :limit="SHOWN" />
        <DiffBlock v-else-if="f.lines.length > 0" :file="{ path: f.path, lines: f.lines, added: f.added ?? 0, removed: f.removed ?? 0 }" :limit="SHOWN" headless />
        <p v-if="f.more > 0" class="m-quiet" data-console-cut>{{ fill(all ? 'viewer.cut' : 'console.linesMore', { n: f.more }) }}</p>
      </div>
      <CodeBlock v-if="json !== null" :text="json" lang="json" :limit="SHOWN" />
      <template v-else-if="detail.output.length > 0">
        <p v-for="(l, i) in detail.output" :key="'o' + i" class="m-quiet whitespace-pre-wrap break-words" data-console-output>{{ l }}</p>
        <template v-if="all">
          <p v-if="skipped(detail) > 0" class="m-dim" data-console-skipped>{{ fill('viewer.skipped', { n: skipped(detail) }) }}</p>
          <p v-for="(l, i) in detail.tail ?? []" :key="'t' + i" class="m-quiet whitespace-pre-wrap break-words" data-console-output>{{ l }}</p>
        </template>
        <button v-else-if="detail.total > detail.output.length" type="button" class="m-quiet m-press" data-console-whole @click.stop="emit('whole')">{{ fill('console.linesMore', { n: detail.total - detail.output.length }) }}</button>
      </template>
    </div>
  </div>
</template>
