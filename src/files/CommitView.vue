<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { copyText } from '../app/copy.js';
import { observeLayoutRect } from '../app/feed.js';
import type { Session } from '../app/session.js';
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import { paneOfFile, type CommitPane, type ComparePane } from '../panes/panes.js';
import type { GitCommit, GitCommitFile, GitCompare } from '../protocol/index.js';
import { linesOf } from '@opencck/mercurius-editor';
import ChangesView from './ChangesView.vue';
import { fits, parsePatch, type Changes } from './changes.js';
import FileTree from './FileTree.vue';
import { lookOfState, shareGit } from './git.js';
import { foldersOf } from './history.js';
import { setLook, useLook } from './look.js';
import { plainMessage, plainName, plainText } from './names.js';
import { joinPath, type TreeRow } from './tree.js';
import '../chat/words.js';
import './files.css';
import './words.js';

// A commit on its tab: what is told of it, the files it changed against its first parent, and the changes of the one
// chosen; or in the same way what one commit got since it went its own way from another. A place of secrets is shown only after a question, and the answer is for that file alone and as long as the
// tab is open.
// spec: brief/client-app.md#панель-истории (main repository)
// spec: brief/client-app.md#ветки-и-сравнение (main repository)
const props = defineProps<{ session: Session; file: CommitPane | ComparePane }>();
const emit = defineEmits<{ open: [pane: string, how: 'preview' | 'stay' | 'beside'] }>();

/** px: the files beside the changes, two texts side by side */
const BESIDE = 640;
const TWO = 560;
const TREE = 240;

/** what is on the tab: of a commit, or of a comparison */
const told = shallowRef<{ commit: GitCommit; compare: null } | { commit: null; compare: GitCompare } | null>(null);
const commit = computed(() => told.value?.commit ?? null);
const compare = computed(() => told.value?.compare ?? null);
const about = computed(() => told.value?.commit ?? told.value?.compare ?? null);
/** the commit whose files are shown */
const hash = computed(() => (props.file.view === 'commit' ? props.file.hash : props.file.to));
/** the repository that has the commit */
const repo = ref('');
const failed = ref('');
const selected = ref<string | null>(null);
const closed = ref(new Set<string>());
const agreed = ref(new Set<string>());

let release: (() => void) | undefined;
let stopRepos: (() => void) | undefined;
let turn = 0;
/** The innermost repository of the path first: a file may lie now in a repository made after the commit. */
async function read(paths: readonly string[]): Promise<void> {
  const mine = ++turn;
  const file = props.file;
  let error = t('git.noRepo');
  for (const at of paths) {
    const got = file.view === 'commit' ? await props.session.gitCommit(file.source, at, file.hash) : await props.session.gitCompare(file.source, at, file.from, file.to);
    if (mine !== turn) {
      return;
    }
    if (!('error' in got)) {
      [repo.value, told.value, failed.value] = [at, 'hash' in got ? { commit: got, compare: null } : { commit: null, compare: got }, ''];
      const wanted = file.path === at ? '' : at === '' ? file.path : file.path.slice(at.length + 1);
      selected.value = got.files.some(f => f.path === wanted) ? wanted : got.files.length === 1 ? got.files[0]!.path : null;
      return;
    }
    error = got.error;
  }
  failed.value = error;
}
function start(): void {
  stopRepos?.();
  release?.();
  turn++;
  [told.value, failed.value, selected.value, closed.value, agreed.value] = [null, '', null, new Set(), new Set()];
  const { source, path } = props.file;
  const got = shareGit(props.session, source);
  release = got?.release;
  if (got === null) {
    failed.value = t('git.noRepo');
    return;
  }
  const { place } = got;
  const done = place.use(() => false);
  release = () => {
    done();
    got.release();
  };
  stopRepos = watch([place.known, place.error] as const, ([known, error]) => {
    if (known) {
      stopRepos?.();
      void read(place.repos.value.map(r => r.path).filter(p => p === '' || p === path || path.startsWith(p + '/')).sort((a, b) => b.length - a.length));
    } else if (error !== '') {
      failed.value = error;
    }
  }, { flush: 'post' });
  if (place.known.value) {
    stopRepos();
    void read(place.repos.value.map(r => r.path).filter(p => p === '' || p === path || path.startsWith(p + '/')).sort((a, b) => b.length - a.length));
  }
}
watch(() => paneOfFile(props.file), start, { immediate: true });
onBeforeUnmount(() => {
  turn++;
  diffTurn++;
  stopRepos?.();
  release?.();
  unwatch?.();
});

// --- the files
const byPath = computed(() => new Map((about.value?.files ?? []).map(f => [f.path, f])));
const folders = computed(() => foldersOf((about.value?.files ?? []).map(f => ({ path: f.path, gone: f.state === 'deleted' }))));
const opened = computed(() => new Set([...folders.value.keys()].filter(p => !closed.value.has(p))));
function toggle(path: string, open: boolean): void {
  const next = new Set(closed.value);
  if (open) {
    next.delete(path);
  } else {
    next.add(path);
  }
  closed.value = next;
}
const lookOf = (row: TreeRow) => {
  const f = byPath.value.get(row.path);
  return f === undefined ? undefined : lookOfState(f.state, f.path, f.from);
};
const chosen = computed((): GitCommitFile | null => (selected.value === null ? null : byPath.value.get(selected.value) ?? null));

// --- the changes of the chosen one
const changes = shallowRef<Changes | null>(null);
const lines = shallowRef<readonly string[] | null>(null);
const gone = ref(false);
const asks = ref(false);
const note = ref('');
let diffTurn = 0;
async function readChanges(): Promise<void> {
  const mine = ++diffTurn;
  const [f, at] = [chosen.value, repo.value];
  [changes.value, lines.value, gone.value, asks.value, note.value] = [null, null, false, false, ''];
  if (f === null) {
    return;
  }
  note.value = t('loading');
  const { source } = props.file;
  const revision = hash.value;
  const base = props.file.view === 'commit' ? 'parent' : compare.value?.base ?? props.file.from;
  const may = agreed.value.has(f.path);
  const got = await props.session.gitDiff(source, at, f.path, base, may, { revision, ...(f.from === null ? {} : { from: f.from }) });
  if (mine !== diffTurn) {
    return;
  }
  const next = 'error' in got || got.consent || got.cut || got.binary || got.patch === '' ? null : parsePatch(got.patch);
  if ('error' in got || next === null) {
    asks.value = !('error' in got) && got.consent;
    note.value = 'error' in got ? got.error : got.consent ? '' : got.cut ? t('git.cut') : got.binary ? t('git.binary') : t('git.same');
    return;
  }
  const deleted = f.state === 'deleted';
  // the text the changes lie on; without it only the changed places are drawn
  const old = deleted ? null : await props.session.gitFile(source, at, f.path, revision, may);
  if (mine !== diffTurn) {
    return;
  }
  const text = deleted ? [''] : old === null || 'error' in old || old.consent || old.text === null ? null : linesOf(old.text);
  const under = text !== null && fits(next, text) ? text : null;
  [changes.value, lines.value, gone.value, note.value] = [next, under, deleted && under !== null, ''];
}
watch([chosen, agreed], () => void readChanges(), { immediate: true });
function agree(): void {
  if (selected.value !== null) {
    agreed.value = new Set([...agreed.value, selected.value]);
  }
}

const box = ref<HTMLElement | null>(null);
const width = ref(0);
let unwatch: (() => void) | undefined;
onMounted(() => {
  unwatch = observeLayoutRect(box.value, r => (width.value = r.width));
});
const both = computed(() => width.value >= BESIDE);
const wide = computed(() => width.value - (both.value ? TREE : 0) >= TWO);
const look = useLook();
const split = computed(() => look.value.split && wide.value && !gone.value);
const turnSplit = (): void => setLook({ split: !look.value.split });
const drawn = ref<{ step(by: 1 | -1): void } | null>(null);

const when = computed(() => (commit.value === null ? '' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(commit.value.at * 1000))));
const copied = ref(false);
async function copyHash(): Promise<void> {
  copied.value = await copyText(hash.value);
  setTimeout(() => (copied.value = false), 1500);
}
function openNow(): void {
  if (chosen.value !== null) {
    emit('open', paneOfFile({ view: 'text', source: props.file.source, path: joinPath(repo.value, chosen.value.path) }), 'stay');
  }
}
</script>

<template>
  <div ref="box" class="flex h-full min-h-0 flex-col" :data-commit-view="hash">
    <p v-if="about === null" class="m-auto p-6 text-sm text-muted" :role="failed === '' ? undefined : 'alert'">
      {{ failed === '' ? t('loading') : failed }}
      <UButton v-if="failed !== ''" class="ms-2" size="sm" color="neutral" variant="soft" icon="i-lucide-refresh-cw" @click="start">{{ t('files.refresh') }}</UButton>
    </p>
    <template v-else>
      <div v-if="both || chosen === null" class="shrink-0 border-b border-default px-3 py-1.5 text-sm">
        <p v-if="file.view === 'compare'" class="flex flex-wrap items-center gap-x-3 text-xs text-muted" data-commit-compared>
          <span class="font-mono" :title="file.from + ' … ' + file.to">{{ file.from.slice(0, 8) }} … {{ file.to.slice(0, 8) }}</span>
          <span v-if="compare !== null && compare.ahead !== null && compare.behind !== null">{{ fill('commits.apart', { ahead: compare.ahead, behind: compare.behind }) }}</span>
          <span v-if="compare?.base === null">{{ t('commits.apart.none') }}</span>
          <span>{{ fill('commits.files', { n: about.files.length + (about.more ? '+' : '') }) }}</span>
        </p>
        <div v-if="commit !== null" class="max-h-36 overflow-y-auto whitespace-pre-wrap break-words" data-commit-message>{{ plainMessage(commit.message) }}</div>
        <p v-if="commit?.cut" class="text-xs text-dimmed">{{ t('commits.cut') }}</p>
        <p v-if="commit !== null" class="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-muted">
          <span>{{ plainText(commit.author) }} <span class="text-dimmed">{{ plainText(commit.mail) }}</span></span><span>{{ when }}</span>
          <button type="button" class="font-mono hover:text-default" :title="t(copied ? 'files.copied' : 'commits.copyHash')" data-commit-hash @click="copyHash">{{ commit.hash.slice(0, 12) }}</button>
          <span>{{ fill('commits.files', { n: commit.files.length + (commit.more ? '+' : '') }) }}</span>
          <span v-if="commit.parents.length > 1">{{ t('commits.merge') }}</span>
        </p>
      </div>
      <div class="flex min-h-0 flex-1">
        <div v-if="both || chosen === null" class="flex min-h-0 flex-col" :class="both ? 'shrink-0 border-e border-default' : 'w-full'" :style="both ? { width: TREE + 'px' } : undefined">
          <p v-if="about.files.length === 0" class="px-3 py-1 text-sm text-muted">{{ t(commit === null ? 'commits.sameFiles' : 'commits.noFiles') }}</p>
          <FileTree v-else class="min-h-0 flex-1" :folders="folders" :open="opened" :look="lookOf" :selected="selected" :label="t('commits.title')" @toggle="toggle" @select="byPath.has($event) && (selected = $event)" @open="path => (selected = path)" />
          <p v-if="about.more" class="shrink-0 px-3 py-0.5 text-xs text-warning" role="status">{{ t('commits.moreFiles') }}</p>
        </div>
        <div v-if="chosen !== null" class="flex min-h-0 min-w-0 flex-1 flex-col">
          <div class="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-default px-2 py-1 text-xs">
            <UButton v-if="!both" size="xs" color="neutral" variant="ghost" icon="i-lucide-arrow-left" data-commit-back @click="selected = null">{{ t('commits.back') }}</UButton>
            <span class="min-w-0 truncate" :title="plainText(chosen.path)">{{ plainName(chosen.path) }}<span v-if="chosen.from !== null" class="text-muted"> · {{ fill('git.from', { name: plainText(chosen.from) }) }}</span></span>
            <span v-if="chosen.added !== null && chosen.removed !== null" class="tabular-nums" :title="fill('git.lines', { added: chosen.added, removed: chosen.removed })"><span class="m-git-added">+{{ chosen.added }}</span> <span class="m-git-deleted">−{{ chosen.removed }}</span></span>
            <span class="ms-auto flex">
              <template v-if="changes !== null">
                <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-columns-2" :disabled="!wide || gone" :aria-pressed="split" :aria-label="t('git.view.split')" :title="t('git.view.split')" data-commit-split @click="turnSplit" />
                <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-arrow-up" :aria-label="t('git.previousChange')" :title="t('git.previousChange')" @click="drawn?.step(-1)" />
                <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-arrow-down" :aria-label="t('git.nextChange')" :title="t('git.nextChange')" @click="drawn?.step(1)" />
              </template>
              <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-file" :aria-label="t('commits.openFile')" :title="t('commits.openFile')" data-commit-now @click="openNow" />
            </span>
          </div>
          <ChangesView v-if="changes !== null" ref="drawn" :key="chosen.path" class="min-h-0 flex-1" :path="chosen.path" :changes="changes" :lines="lines" :split="split" :gone="gone" />
          <div v-else class="m-auto max-w-sm p-6 text-center text-sm text-muted">
            <template v-if="asks">
              <p class="mb-3">{{ t('commits.secret') }}</p>
              <UButton size="sm" color="warning" variant="soft" icon="i-lucide-lock-open" data-commit-agree @click="agree">{{ t('commits.show') }}</UButton>
            </template>
            <p v-else role="status">{{ note }}</p>
          </div>
        </div>
        <p v-else-if="both" class="m-auto p-6 text-sm text-muted">{{ t('commits.pick') }}</p>
      </div>
    </template>
  </div>
</template>
