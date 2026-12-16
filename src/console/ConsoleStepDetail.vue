<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import type { StepDetail, StepFile } from '../protocol/index.js';
import CodeBlock from '../render/CodeBlock.js';
import DiffBlock from '../render/DiffBlock.js';
import { languageOfFile } from '../render/languages.js';
import './words.js';

// What is behind the line of a step, read when the line comes near the screen: the changed lines of each file (a new
// one — its beginning as code), what a command printed first. Nothing to see — nothing is drawn, and nothing is said:
// the line of the step stays as it is for everybody.
// spec: brief/client-app.md#подробности-шага (main repository)
const props = defineProps<{ number: number; detailOf: (step: number) => Promise<StepDetail | null> }>();

/** lines of a file shown before "… +N lines" */
const SHOWN = 10;

const root = ref<HTMLElement | null>(null);
const detail = shallowRef<StepDetail | null>(null);
let alive = true;
let observer: IntersectionObserver | null = null;

async function read(): Promise<void> {
  const got = await props.detailOf(props.number);
  if (alive) {
    detail.value = got;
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
        <p v-if="f.more > 0" class="m-quiet">{{ fill('console.linesMore', { n: f.more }) }}</p>
      </div>
      <template v-if="detail.output.length > 0">
        <p v-for="(l, i) in detail.output" :key="'o' + i" class="m-quiet whitespace-pre-wrap break-words" data-console-output>{{ l }}</p>
        <p v-if="detail.total > detail.output.length" class="m-dim">{{ fill('console.linesMore', { n: detail.total - detail.output.length }) }}</p>
      </template>
    </div>
  </div>
</template>
