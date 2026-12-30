<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import SearchField from '../kit/SearchField.vue';
import { useMenu } from '../app/context-menu.js';
import { copyText } from '../app/copy.js';
import type { Session } from '../app/session.js';
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import { filePaneOf, paneOfFile } from '../panes/panes.js';
import type { GitBranch, GitBranches, GitCommitRow, GitCompare, GitRef } from '../protocol/index.js';
import CommitLanes from './CommitLanes.vue';
import { compareWith } from './compare.js';
import GitActs from './GitActs.vue';
import GitButtons from './GitButtons.vue';
import { pathInRepo, shareGit, type GitPlace } from './git.js';
import { createHistory, type History, type Range } from './history.js';
import { lanesOf } from './lanes.js';
import { plainName, plainText } from './names.js';
import { useSources } from './source.js';
import { joinPath } from './tree.js';
import '../chat/words.js';
import './files.css';
import './words.js';

// The commits of a repository of a context, or those of one file by all the names it had. What is asked for becomes a
// tab; the texts of commits are other people's and are drawn as text alone.
// spec: brief/client-app.md#панель-истории (main repository)
const props = defineProps<{
  session: Session;
  context: string;
  /** the history of this file alone */
  file?: { source: string; path: string } | undefined;
  /** the pane on screen now: its commit is marked */
  current?: string | null | undefined;
  /** a commit can stand beside what is on screen */
  beside?: boolean;
}>();
const emit = defineEmits<{ open: [pane: string, how: 'preview' | 'stay' | 'beside'] }>();

/** the search waits for a pause in typing, ms */
const FIND_AFTER = 300;
/** px before the end of the list where the next page is asked for */
const AHEAD = 400;

const { source: common, error: failed, read: readSource } = useSources(props.session, () => props.context);
const source = computed(() => props.file?.source ?? common.value);
const git = shallowRef<GitPlace | null>(null);
const chosen = ref<string | null>(null);
const query = ref('');
const by = ref<'text' | 'author'>('text');
const history = shallowRef<History | null>(null);
const root = ref<HTMLElement | null>(null);
const list = ref<HTMLElement | null>(null);

watch(source, () => {
  chosen.value = null;
}, { flush: 'sync' });

let leave: (() => void) | undefined;
watch([source, () => props.session.has('explorer.git')] as const, ([id]) => {
  leave?.();
  const got = id === null ? null : shareGit(props.session, id);
  git.value = got?.place ?? null;
  const done = got?.place.use(path => path === repo.value);
  leave = () => {
    done?.();
    got?.release();
  };
}, { immediate: true });
onBeforeUnmount(() => {
  leave?.();
  clearTimeout(timer);
});

const repos = computed(() => git.value?.repos.value ?? []);
/** the path of the repository; null — there is none */
const repo = computed((): string | null => (props.file !== undefined ? git.value?.repoOf(props.file.path)?.path
  : repos.value.some(r => r.path === chosen.value) ? chosen.value : repos.value.find(r => r.path === '')?.path ?? repos.value[0]?.path) ?? null);
const path = computed(() => (props.file === undefined || repo.value === null ? '' : pathInRepo(repo.value, props.file.path) ?? ''));

/** the last commit of the repository, as its state says */
const head = computed(() => repos.value.find(r => r.path === repo.value)?.status?.head ?? '');

// spec: brief/client-app.md#действия-git-и-удалённые-репозитории (main repository)
const acts = ref<InstanceType<typeof GitActs> | null>(null);
const actsOn = computed(() => (props.file === undefined && props.session.has('explorer.act') && git.value?.act.value === true && props.session.agent.value.connection === 'online' ? repos.value.find(r => r.path === repo.value) : undefined));
function acted(): void {
  git.value?.refresh();
  void readBranches();
}

// --- the branch the list goes down from, and the one it is compared with
// spec: brief/client-app.md#ветки-и-сравнение (main repository)
const branches = shallowRef<GitBranches>({ items: [], more: false });
/** '' — where the folder stands, `*` — every branch, else the kind and the name of a branch or a tag */
const branch = ref('');
/** '' — nothing is compared */
const against = ref('');
const keyOf = (b: GitBranch): string => b.kind + ':' + b.name;
const hashOf = (key: string): string => branches.value.items.find(b => keyOf(b) === key)?.hash ?? '';
const canBranches = computed(() => props.file === undefined && git.value?.branches.value === true && repo.value !== null);
const groups = computed(() => (['branch', 'remote', 'tag'] as const).map(kind => ({ kind, items: branches.value.items.filter(b => b.kind === kind) })).filter(g => g.items.length > 0));
const all = computed(() => branch.value === '*');
/** the commit the list must begin with */
const tip = computed(() => (branch.value === '' || all.value ? '' : hashOf(branch.value)) || head.value);
const without = computed(() => (all.value ? '' : hashOf(against.value)));
let branchTurn = 0;
async function readBranches(): Promise<void> {
  const mine = ++branchTurn;
  if (!canBranches.value) {
    branches.value = { items: [], more: false };
    return;
  }
  const got = await props.session.gitBranches(source.value!, repo.value!);
  if (mine === branchTurn && !('error' in got)) {
    branches.value = got;
    // a branch that is no more is not looked at
    branch.value = branch.value === '' || all.value || hashOf(branch.value) !== '' ? branch.value : '';
    against.value = hashOf(against.value) === '' ? '' : against.value;
  }
}
watch([source, repo], () => {
  [branch.value, against.value, branches.value] = ['', '', { items: [], more: false }];
}, { flush: 'sync' });
watch([source, repo, canBranches, head], () => void readBranches(), { immediate: true });

const compared = shallowRef<GitCompare | null>(null);
const notCompared = ref('');
let compareTurn = 0;
watch([source, repo, without, tip] as const, async ([id, at, from, to]) => {
  const mine = ++compareTurn;
  [compared.value, notCompared.value] = [null, ''];
  if (id === null || at === null || from === '' || to === '') {
    return;
  }
  const got = await props.session.gitCompare(id, at, from, to);
  if (mine === compareTurn) {
    [compared.value, notCompared.value] = 'error' in got ? [null, got.error] : [got, ''];
  }
});
function openCompared(): void {
  if (source.value !== null && repo.value !== null && without.value !== '' && tip.value !== '') {
    emit('open', paneOfFile({ view: 'compare', from: without.value, to: tip.value, source: source.value, path: repo.value }), 'stay');
  }
}

let tried = '';
function start(): void {
  tried = tip.value;
  const range: Range = { from: branch.value === '' || all.value ? '' : tip.value, ...(all.value ? { all: true } : {}), ...(without.value === '' ? {} : { without: without.value }) };
  void history.value?.start(query.value.trim(), by.value, range);
}
watch([all, () => (branch.value === '' ? '' : tip.value), without], () => {
  start();
  list.value?.scrollTo?.({ top: 0 });
});
watch([source, repo, path] as const, ([id, at, file]) => {
  history.value = id === null || at === null || (props.file !== undefined && file === '') ? null : createHistory(o => props.session.gitLog(id, at, { path: file, ...o }));
  git.value?.fill();
  start();
}, { immediate: true });
let timer: ReturnType<typeof setTimeout> | undefined;
watch(query, () => {
  clearTimeout(timer);
  timer = setTimeout(start, FIND_AFTER);
});
watch(by, () => {
  if (query.value.trim() !== '') {
    start();
  }
});

// --- new commits: a list at its start is read anew by itself, once for a commit; else a line offers it
const fresh = computed(() => history.value !== null && !history.value.reading.value && tip.value !== '' && history.value.error.value === '' && history.value.from.value !== tip.value);
watch(fresh, (is) => {
  if (is && tried !== tip.value && query.value.trim() === '' && (list.value?.scrollTop ?? 0) === 0) {
    start();
  }
}, { flush: 'post' });
function again(): void {
  git.value?.refresh();
  void readBranches();
  if (history.value === null) {
    void readSource();
  }
  start();
  list.value?.scrollTo?.({ top: 0 });
}
// spec: brief/client-app.md#события-панелей (main repository) — the server tells when files of the context changed
watch([() => props.session.agent.value.panels['files:' + props.context], () => props.session.agent.value.connection === 'online'] as const, ([, online]) => {
  if (online) {
    git.value?.refresh();
  }
});
const focused = (): void => git.value?.refresh();
onMounted(() => window.addEventListener('focus', focused));
onBeforeUnmount(() => window.removeEventListener('focus', focused));

const items = computed(() => history.value?.items.value ?? []);
/** the lines of branches make sense only where commit after commit is there */
const lanes = computed(() => (props.file === undefined && query.value.trim() === '' ? lanesOf(items.value) : null));
function onScroll(): void {
  const el = list.value;
  if (el !== null && el.scrollTop + el.clientHeight + AHEAD >= el.scrollHeight) {
    void history.value?.next();
  }
}

const marked = computed(() => {
  const f = filePaneOf(props.current);
  return f?.view === 'commit' && f.source === source.value ? f.hash : null;
});
const paneOf = (c: GitCommitRow): string => paneOfFile({ view: 'commit', hash: c.hash, source: source.value!, path: path.value === '' ? repo.value! : joinPath(repo.value!, c.path ?? path.value) });
function open(c: GitCommitRow, how: 'preview' | 'stay' | 'beside'): void {
  if (source.value !== null && repo.value !== null) {
    emit('open', paneOf(c), how);
  }
}
/** The file as it is now against this commit: its tab shows the changes. */
function compare(c: GitCommitRow): void {
  if (props.file !== undefined) {
    compareWith(props.session, props.file.source, props.file.path, { hash: c.hash, from: c.path ?? path.value });
    emit('open', paneOfFile({ view: 'text', source: props.file.source, path: props.file.path }), 'stay');
  }
}
/** up and down go from row to row */
function move(e: KeyboardEvent, step: 1 | -1): void {
  const row = (e.currentTarget as HTMLElement).closest('[data-commit]');
  const next = step === 1 ? row?.nextElementSibling : row?.previousElementSibling;
  next?.querySelector<HTMLElement>('[data-commit-open]')?.focus();
}
useMenu(root, (target) => {
  const hash = target.at?.closest<HTMLElement>('[data-commit]')?.dataset.commit;
  const c = items.value.find(i => i.hash === hash);
  return c === undefined ? [[{ label: t('files.refresh'), icon: 'i-lucide-refresh-cw', run: again }]] : [[
    { label: t('commits.open'), icon: 'i-lucide-git-commit-horizontal', run: () => open(c, 'stay') },
    ...(props.beside ? [{ label: t('files.openBeside'), icon: 'i-lucide-columns-2', run: () => open(c, 'beside') }] : []),
    ...(props.file === undefined ? [] : [{ label: t('commits.compare'), icon: 'i-lucide-file-diff', run: () => compare(c) }]),
  ], [{ label: t('commits.copyHash'), icon: 'i-lucide-copy', run: () => void copyText(c.hash) }], [{ label: t('files.refresh'), icon: 'i-lucide-refresh-cw', run: again }]];
});

const time = new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' });
const ICONS: Record<GitRef['kind'], string> = { head: 'i-lucide-git-branch', branch: 'i-lucide-git-branch', remote: 'i-lucide-cloud', tag: 'i-lucide-tag' };
</script>

<template>
  <div ref="root" class="flex h-full min-h-0 flex-col" :data-history-panel="context">
    <p v-if="file !== undefined" class="shrink-0 truncate px-3 pt-1 text-xs text-muted" :title="t('commits.ofFile')">{{ t('commits.ofFile') }}: <span class="text-default">{{ plainName(file.path) }}</span></p>
    <div class="flex shrink-0 flex-wrap items-center gap-1 px-2 py-1">
      <select v-if="file === undefined && repos.length > 1" :value="repo" class="max-w-32 rounded border border-default bg-default px-1 py-1 text-xs" :aria-label="t('git.repo')" :title="t('git.repo')" data-history-repo @change="chosen = ($event.target as HTMLSelectElement).value">
        <option v-for="r in repos" :key="r.path" :value="r.path">{{ r.path === '' ? '/' : plainText(r.path) }}</option>
      </select>
      <SearchField v-model="query" class="min-w-36 flex-1" :placeholder="t(by === 'author' ? 'commits.findAuthor' : 'commits.find')" name="commits-search" />
      <select v-model="by" class="rounded border border-default bg-default px-1 py-1 text-xs" :aria-label="t('commits.by')" :title="t('commits.by')" data-history-by>
        <option value="text">{{ t('commits.by.text') }}</option>
        <option value="author">{{ t('commits.by.author') }}</option>
      </select>
      <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-refresh-cw" :aria-label="t('files.refresh')" :title="t('files.refresh')" data-history-refresh @click="again" />
      <GitButtons v-if="actsOn !== undefined && source !== null" :repo="actsOn" :busy="acts?.busy" :bare="acts?.bare" @act="acts?.start($event)" />
    </div>
    <template v-if="actsOn !== undefined && source !== null">
      <GitActs ref="acts" :key="source + '\n' + actsOn.path" :session="session" :source="source" :repo="actsOn" :open="false" @done="acted" />
    </template>
    <div v-if="canBranches && branches.items.length > 0" class="flex shrink-0 flex-wrap items-center gap-1 px-2 pb-1 text-xs">
      <select v-model="branch" class="max-w-48 min-w-0 flex-1 rounded border border-default bg-default px-1 py-1" :aria-label="t('commits.branch')" :title="t('commits.branch')" data-history-branch>
        <option value="">{{ t('commits.branch.head') }}</option>
        <option value="*">{{ t('commits.branch.all') }}</option>
        <optgroup v-for="g in groups" :key="g.kind" :label="t('commits.branch.' + g.kind)">
          <option v-for="b in g.items" :key="b.name" :value="keyOf(b)">{{ plainText(b.name) }}</option>
        </optgroup>
      </select>
      <select v-if="!all" v-model="against" class="max-w-48 min-w-0 flex-1 rounded border border-default bg-default px-1 py-1" :aria-label="t('commits.against')" :title="t('commits.against')" data-history-against>
        <option value="">{{ t('commits.against.none') }}</option>
        <optgroup v-for="g in groups" :key="g.kind" :label="t('commits.branch.' + g.kind)">
          <option v-for="b in g.items" :key="b.name" :value="keyOf(b)">{{ plainText(b.name) }}</option>
        </optgroup>
      </select>
      <span v-if="branches.more" class="text-dimmed">{{ t('commits.branch.more') }}</span>
    </div>
    <div v-if="without !== '' && (compared !== null || notCompared !== '')" class="flex shrink-0 flex-wrap items-center gap-2 px-3 pb-1 text-xs text-muted" role="status" data-history-compared>
      <span v-if="compared === null" class="text-error">{{ notCompared }}</span>
      <template v-else>
        <span v-if="compared.ahead !== null && compared.behind !== null">{{ fill('commits.apart', { ahead: compared.ahead, behind: compared.behind }) }}</span>
        <span v-if="compared.base === null">{{ t('commits.apart.none') }}</span>
        <UButton size="xs" color="neutral" variant="soft" icon="i-lucide-git-compare" data-history-changed @click="openCompared">{{ fill('commits.files', { n: compared.files.length + (compared.more ? '+' : '') }) }}</UButton>
      </template>
    </div>
    <button v-if="fresh && items.length > 0" type="button" class="shrink-0 px-3 py-0.5 text-start text-xs text-primary hover:underline" data-history-fresh @click="again">{{ t('commits.fresh') }}</button>
    <p v-if="failed !== '' || (git !== null && git.error.value !== '') || (history !== null && history.error.value !== '')" class="shrink-0 px-3 py-0.5 text-xs text-error" role="alert" data-history-error>{{ failed || history?.error.value || git?.error.value }}</p>
    <p v-if="git !== null && git.known.value && repo === null" class="px-3 py-1 text-sm text-muted">{{ t('git.noRepo') }}</p>
    <div v-else ref="list" class="min-h-0 flex-1 overflow-y-auto overscroll-contain" role="list" :aria-label="t('commits.title')" @scroll.passive="onScroll">
      <div
        v-for="(c, n) in items" :key="c.hash" role="listitem" class="m-commit group" :class="{ 'm-commit-on': c.hash === marked }" :data-commit="c.hash"
        @click="open(c, 'preview')" @dblclick="open(c, 'stay')"
      >
        <CommitLanes v-if="lanes !== null" :row="lanes.rows[n]!" :width="lanes.width" :merge="c.parents.length > 1" />
        <button type="button" class="block w-full min-w-0 text-start" :aria-current="c.hash === marked ? 'true' : undefined" data-commit-open @keydown.down.prevent="move($event, 1)" @keydown.up.prevent="move($event, -1)">
          <span class="flex min-w-0 items-center gap-1">
            <span class="truncate text-[13px]" :title="plainText(c.subject)">{{ plainText(c.subject) }}</span>
          </span>
          <span class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
            <span v-for="r in c.refs" :key="r.kind + r.name" class="m-commit-ref" :class="{ 'm-commit-ref-head': r.kind === 'head' }" :title="plainText(r.name)"><UIcon :name="ICONS[r.kind]" class="size-3 shrink-0" /><span class="truncate">{{ plainText(r.name) }}</span></span>
            <span class="truncate" :title="plainText(c.mail)">{{ plainText(c.author) }}</span><span class="shrink-0 tabular-nums">{{ time.format(new Date(c.at * 1000)) }}</span><span class="shrink-0 font-mono">{{ c.hash.slice(0, 8) }}</span><span v-if="c.parents.length > 1" class="shrink-0">{{ t('commits.isMerge') }}</span>
          </span>
          <span v-if="file !== undefined && c.path !== null && c.path !== path" class="block truncate text-xs text-dimmed">{{ plainText(c.path) }}</span>
        </button>
        <UButton v-if="file !== undefined" size="xs" color="neutral" variant="ghost" icon="i-lucide-file-diff" :aria-label="t('commits.compare')" :title="t('commits.compare')" data-commit-compare @click.stop="compare(c)" @dblclick.stop />
      </div>
      <p v-if="history === null || (history.reading.value && items.length === 0)" class="px-3 py-1 text-sm text-muted">{{ t('loading') }}</p>
      <p v-else-if="items.length === 0 && history.error.value === ''" class="px-3 py-1 text-sm text-muted" data-history-none>{{ t(history.late.value ? 'commits.late' : query.trim() === '' ? 'commits.none' : 'commits.nothing') }}</p>
      <UButton v-else-if="history.more.value" class="m-2" size="xs" color="neutral" variant="soft" :loading="history.reading.value" data-history-more @click="history.next()">{{ t('commits.more') }}</UButton>
    </div>
  </div>
</template>
