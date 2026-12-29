<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { observeLayoutRect } from '../app/feed.js';
import { useBack } from '../app/guards.js';
import type { Images } from '../app/images.js';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import { filePaneOf, movedPane } from '../panes/panes.js';
import type { FileRef } from '../protocol/index.js';
import CloseAsk from './CloseAsk.vue';
import { editsOf, unsavedOf } from './edits.js';
import ExplorerSide from './ExplorerSide.vue';
import FileIcon from './FileIcon.vue';
import FilePaneView from './FilePaneView.vue';
import { plainText, titleOfFile } from './names.js';
import { createFileTabs, type FileTabs } from './tabs.js';
import './words.js';

// The files beside a chat: the tree and the files opened from it as tabs of one column; with room for both the tree
// stays at the side of the file. The tabs of a context wait while the column shows something else.
// spec: brief/client-app.md#панель-файлов (main repository) — вид «чат»
const props = defineProps<{
  session: Session; context: string; images?: Images | undefined; download?: ((chat: string, file: FileRef) => void) | null | undefined;
  /** a file asked for from elsewhere: a new object — a new asking */
  wanted?: { pane: string; stay: boolean } | undefined;
}>();

/** px: the tree and the file side by side */
const BOTH = 640;
const box = ref<HTMLElement | null>(null);
const width = ref(0);
const both = computed(() => width.value >= BOTH);
const tabs = computed(() => tabsOf(props.session, props.context));
const file = computed(() => filePaneOf(tabs.value.active.value));
const focus = ref(false);
const nameOf = (pane: string): string => {
  const f = filePaneOf(pane);
  return f === null ? '' : titleOfFile(f);
};
const hintOf = (pane: string): string => {
  const f = filePaneOf(pane);
  return f === null ? '' : f.view === 'commit' ? f.hash : f.view === 'compare' ? f.from + '…' + f.to : plainText(f.path);
};

/** the tab being closed whose text is not saved */
const closing = ref<string | null>(null);
function close(pane: string): void {
  if (unsavedOf(props.session, pane) === undefined) {
    tabs.value.close(pane);
  } else {
    closing.value = pane;
  }
}
function closed(): void {
  if (closing.value !== null) {
    tabs.value.close(closing.value);
    closing.value = null;
  }
}
function open(pane: string, stay: boolean): void {
  focus.value = stay;
  tabs.value.open(pane, stay);
}
watch(() => props.wanted, (w) => {
  // the column comes back with the asking it was opened with: that one is done
  if (w !== undefined && !done.has(w)) {
    done.add(w);
    open(w.pane, w.stay);
  }
}, { immediate: true });

// at once: the tree then opens the file under its new name, and it is there already
watch(() => editsOf(props.session).renamed.value, (r) => {
  for (const pane of r === null ? [] : tabs.value.panes.value) {
    const to = movedPane(pane, r!.source, r!.from, r!.to);
    if (to !== null) {
      tabs.value.swap(pane, to);
    }
  }
}, { flush: 'sync' });

let stop: (() => void) | undefined;
onMounted(() => {
  stop = observeLayoutRect(box.value, r => (width.value = r.width));
});
onBeforeUnmount(() => stop?.());
// where only one is on screen, the step back from a file is the tree
useBack(() => !both.value && file.value !== null, () => tabs.value.show(null));
</script>

<script lang="ts">
const done = new WeakSet<object>();
const kept = new WeakMap<object, Map<string, FileTabs>>();
/** The tabs of a context, kept as long as the session is. */
function tabsOf(session: Session, context: string): FileTabs {
  let of = kept.get(session);
  if (of === undefined) {
    of = new Map<string, FileTabs>();
    kept.set(session, of);
  }
  // another member signed in on the same session sees none of them
  const key = String(session.agent.value.member?.id ?? 0) + ' ' + context;
  let at = of.get(key);
  if (at === undefined) {
    at = createFileTabs();
    of.set(key, at);
  }
  return at;
}
</script>

<template>
  <div ref="box" class="flex h-full min-h-0 flex-col" data-explorer-column>
    <div v-if="tabs.panes.value.length > 0" class="flex shrink-0 gap-1 overflow-x-auto border-b border-default px-2 py-1 text-xs" role="tablist">
      <button v-if="!both" type="button" role="tab" :aria-selected="file === null" class="flex shrink-0 items-center gap-1 rounded px-2 py-0.5" :class="file === null ? 'bg-elevated font-medium' : 'text-muted'" data-explorer-tree @click="tabs.show(null)">
        <UIcon name="i-lucide-folder-tree" />{{ t('files.title') }}
      </button>
      <span v-for="p in tabs.panes.value" :key="p" class="flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5" :class="tabs.active.value === p ? 'bg-elevated font-medium' : 'text-muted'" :data-explorer-tab="p">
        <button type="button" role="tab" :aria-selected="tabs.active.value === p" class="flex items-center gap-1" :class="{ italic: tabs.preview.value === p }" :title="hintOf(p)" @click="tabs.show(p)" @dblclick="tabs.keep(p)">
          <UIcon v-if="filePaneOf(p)?.view === 'commit'" name="i-lucide-git-commit-horizontal" /><UIcon v-else-if="filePaneOf(p)?.view === 'compare'" name="i-lucide-git-compare" /><FileIcon v-else :path="filePaneOf(p)?.path ?? ''" />{{ nameOf(p) }}<span v-if="unsavedOf(session, p) !== undefined" class="text-warning" role="img" :title="t('files.unsaved')" :aria-label="t('files.unsaved')" data-tab-unsaved>●</span>
        </button>
        <button type="button" class="px-0.5 text-dimmed hover:text-default" :aria-label="t('text.close')" :title="t('text.close')" data-explorer-close @click="close(p)">×</button>
      </span>
    </div>
    <div class="flex min-h-0 flex-1">
      <ExplorerSide
        v-show="both || file === null" :class="both ? 'w-64 shrink-0 border-e border-default' : 'w-full'" :session="session" :context="context" :current="tabs.active.value" :download="download"
        @open="(pane, how) => open(pane, how !== 'preview')"
      />
      <FilePaneView v-if="file !== null" class="min-w-0 flex-1" :session="session" :file="file" :images="images" :download="download" :focus="focus" :current="tabs.active.value" @open="(pane, how) => open(pane, how !== 'preview')" />
      <p v-else-if="both" class="m-auto p-6 text-sm text-muted">{{ t('files.pick') }}</p>
    </div>
    <CloseAsk :session="session" :pane="closing" @close="closed" @stay="closing = null" />
  </div>
</template>
