<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { useMenu, type MenuItem, type MenuSections } from '../app/context-menu.js';
import { copyText } from '../app/copy.js';
import type { Session } from '../app/session.js';
import { activeInput } from '../app/type-focus.js';
import { t } from '../i18n.js';
import ConfirmDialog from '../chat/ConfirmDialog.vue';
import { fill } from '../chat/words.js';
import RowMenu, { type RowAction } from '../kit/RowMenu.vue';
import SearchField from '../kit/SearchField.vue';
import { chatOfSource, filePaneOf, nameOfPath, paneOfFile } from '../panes/panes.js';
import type { FileRef, SourceEntry, SourceFound, SourceRow } from '../protocol/index.js';
import { editsOf } from './edits.js';
import FileDeeds from './FileDeeds.vue';
import FileIcon from './FileIcon.vue';
import FileTree from './FileTree.vue';
import { createExplorer, type Explorer } from './explorer.js';
import GitActs from './GitActs.vue';
import GitButtons from './GitButtons.vue';
import { pathInRepo, shareGit, type GitPlace, type RepoOnScreen, type RowLook } from './git.js';
import { setLook, useLook } from './look.js';
import { mayGoInto, rowDrag, startRowDrag } from './row-drag.js';
import { chooseSource, useSources } from './source.js';
import { pathForText, plainName, plainText } from './names.js';
import { joinPath, parentOf, type Folder, type TreeRow } from './tree.js';
import { useWatched } from './watching.js';
import './files.css';
import './words.js';

// The files of a context: the tree of its source, the search by name in place of it while something is typed, and the
// menu of the right button. What a file asked for becomes — a tab of the console, a tab beside the chat — is the
// owner's to say.
// spec: brief/client-app.md#панель-файлов (main repository)
const props = defineProps<{
  session: Session;
  context: string;
  /** the pane of the file on screen now: it is marked in the tree */
  current?: string | null | undefined;
  download?: ((chat: string, file: FileRef) => void) | null | undefined;
  /** a file can stand beside what is on screen */
  beside?: boolean;
}>();
const emit = defineEmits<{ open: [pane: string, how: 'preview' | 'stay' | 'beside']; /** a file begins to be dragged: a pane may take it */ drag: [pane: string, e: DragEvent] }>();

/** the search waits for a pause in typing, ms */
const FIND_AFTER = 250;
const FIND_FROM = 2;

const { rows: sources, source, row: sourceRow, error: failed, read: readSources } = useSources(props.session, () => props.context);
const sourceName = (s: SourceRow): string => (s.kind === 'sandbox' ? t('files.sandbox') : plainText(s.name ?? '') + (s.holder === undefined ? '' : ` — ${plainText(s.holder)}`)) + (s.why === undefined ? '' : ' — ' + t('files.why.' + s.why));
const tree = shallowRef<Explorer | null>(null);
const selected = ref<string | null>(null);
const query = ref('');
const found = shallowRef<SourceFound | { error: string } | null>(null);
const root = ref<HTMLElement | null>(null);
const online = computed(() => props.session.agent.value.connection === 'online');

watch(source, (id) => {
  tree.value?.dispose();
  selected.value = null;
  query.value = '';
  tree.value = id === null ? null : createExplorer({ source: id, list: (s, paths) => props.session.explorerList(s, paths) });
}, { immediate: true, flush: 'sync' });

// --- git: the states of the rows, the changed files alone, the line at the bottom
// spec: brief/client-app.md#git-в-обозревателе (main repository)
const git = shallowRef<GitPlace | null>(null);
const look = useLook();
let leave: (() => void) | undefined;
/** a repository somebody sees: its folder is a row on the screen, or all the changed files are */
const inSight = (repo: string): boolean => {
  for (let up = parentOf(repo); up !== ''; up = parentOf(up)) {
    if (tree.value?.open.value.has(up) !== true) {
      return look.value.changed;
    }
  }
  return true;
};
watch([source, () => props.session.has('explorer.git')] as const, ([id]) => {
  leave?.();
  const got = id === null ? null : shareGit(props.session, id);
  git.value = got?.place ?? null;
  const done = got?.place.use(inSight);
  leave = () => {
    done?.();
    got?.release();
  };
}, { immediate: true });
onUnmounted(() => leave?.());
watch([() => tree.value?.open.value, () => look.value.changed], () => git.value?.fill());

const repos = computed(() => git.value?.repos.value ?? []);
const onlyChanged = computed(() => look.value.changed && repos.value.length > 0);
/** folders of the changed files the person closed: the rest are open */
const closed = ref(new Set<string>());
const changedFolders = computed((): ReadonlyMap<string, Folder> => git.value?.changed() ?? new Map<string, Folder>());
const folders = computed((): ReadonlyMap<string, Folder> => (onlyChanged.value ? changedFolders.value : tree.value?.folders.value ?? new Map<string, Folder>()));
const opened = computed((): ReadonlySet<string> => (onlyChanged.value ? new Set([...changedFolders.value.keys()].filter(p => !closed.value.has(p))) : tree.value?.open.value ?? new Set()));
const nothing = computed(() => onlyChanged.value && changedFolders.value.get('')?.entries.length === 0 && repos.value.every(r => r.status !== null));
const more = computed(() => onlyChanged.value && repos.value.some(r => r.status?.more));
function toggle(path: string, open: boolean): void {
  if (!onlyChanged.value) {
    tree.value?.toggle(path, open);
    return;
  }
  const next = new Set(closed.value);
  if (open) {
    next.delete(path);
  } else {
    next.add(path);
  }
  closed.value = next;
}
const lookOf = computed(() => {
  const at = git.value;
  return at === null || repos.value.length === 0 ? undefined : (row: TreeRow): RowLook | undefined => (!('name' in row) ? undefined : {
    file: at.stateOf(row.path), tone: row.kind === 'folder' ? at.folderTone(row.path) : at.stateOf(row.path)?.tone, ignored: at.ignored(row.path),
  });
});

/** the repository the line at the bottom is of: the one of the chosen row, else the root one */
const repo = computed((): RepoOnScreen | undefined => (selected.value === null ? undefined : git.value?.repoOf(selected.value)) ?? repos.value.find(r => r.path === '') ?? repos.value[0]);
const branch = computed(() => {
  const r = repo.value;
  return r === undefined ? '' : r.branch !== '' ? plainText(r.branch) + (r.head === '' ? ' · ' + t('git.noCommits') : '') : fill('git.noBranch', { head: r.head.slice(0, 8) });
});
const readAt = computed(() => (repo.value === undefined || repo.value.readAt === 0 ? '' : new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' }).format(new Date(repo.value.readAt))));
/** only a repository the agent made is taken away from here */
const mayDrop = computed(() => git.value?.make.value === true && repos.value.some(r => r.path === '' && r.kind === 'created'));
/** the words of the question are of one source: the answer goes to it and to no other */
const dropping = ref<{ source: string; text: string; agreed: boolean; error: string; busy: boolean } | null>(null);
const failedDeed = ref('');
function askDrop(): void {
  if (source.value !== null) {
    dropping.value = { source: source.value, text: t('git.dropAsk'), agreed: false, error: '', busy: false };
  }
}
watch(source, () => {
  dropping.value = null;
  failedDeed.value = '';
  carried.value = null;
  closed.value = new Set();
});
async function drop(): Promise<void> {
  const at = dropping.value;
  if (at === null || at.busy) {
    return;
  }
  dropping.value = { ...at, busy: true, error: '' };
  const got = await props.session.gitDrop(at.source, at.agreed);
  if (dropping.value?.source !== at.source) {
    return;
  }
  if ('error' in got) {
    dropping.value = { ...at, error: got.error };
  } else if (got.state === 'asks') {
    dropping.value = { ...at, text: fill('git.dropLoses', { commits: got.commits, remotes: got.remotes }), agreed: true, error: '', busy: false };
  } else {
    dropping.value = null;
    failedDeed.value = got.state === 'not_here' ? t('git.notHere') : '';
    refresh();
  }
}
// --- what the person does to the repository of the bar
// spec: brief/client-app.md#действия-git-и-удалённые-репозитории (main repository)
const mayAct = computed(() => props.session.has('explorer.act') && git.value?.act.value === true && online.value);
const acts = ref<InstanceType<typeof GitActs> | null>(null);
const changedWords = computed(() => {
  const status = repo.value?.status ?? null;
  return status === null ? '' : fill('git.count', { n: status.items.length + (status.more ? '+' : '') }) + (readAt.value === '' ? '' : ' · ' + fill('git.readAt', { time: readAt.value }));
});
const barActions = computed((): RowAction[] => [
  ...(!mayAct.value ? [] : [
    { id: 'author', label: t('git.author'), icon: 'i-lucide-user-pen' },
  ]),
  ...(mayDrop.value ? [{ id: 'drop', label: t('git.drop'), icon: 'i-lucide-trash-2', danger: true }] : []),
]);
/** The row is chosen first: the deeds are of the repository it lies in. */
async function onRow(path: string, what: 'stage' | 'unstage' | 'restore'): Promise<void> {
  selected.value = path;
  await nextTick();
  const at = repo.value;
  if (at === undefined || acts.value === null) {
    return;
  }
  const inRepo = pathInRepo(at.path, path);
  if (what !== 'restore') {
    // the state of a submodule stands in the repository around it
    const around = inRepo === null ? git.value?.repoOf(parentOf(path)) : undefined;
    const there = around === undefined ? null : pathInRepo(around.path, path);
    if (inRepo !== null || there !== null) {
      void acts.value.put([inRepo ?? there!], what === 'stage', inRepo === null ? around?.path : undefined);
    }
  } else if (inRepo !== null) {
    acts.value.askRestore(inRepo);
  }
}
/** what may be done to a changed row: a folder has some of its files changed */
function deedsOf(path: string): MenuItem[] {
  const at = git.value;
  if (!mayAct.value || at === null || at.ignored(path)) {
    return [];
  }
  const file = at.stateOf(path);
  const own = repos.value.some(r => r.path === path);
  const folder = file === undefined && !own && at.folderTone(path) !== undefined;
  const stage = { label: t('git.stage'), icon: 'i-lucide-plus', run: () => void onRow(path, 'stage') };
  const unstage = { label: t('git.unstage'), icon: 'i-lucide-minus', run: () => void onRow(path, 'unstage') };
  return folder ? [stage, unstage] : file === undefined ? [] : [
    ...(file.item.work !== null ? [stage] : []), ...(file.staged !== null ? [unstage] : []),
    ...(file.item.work !== null && file.state !== 'untracked' && file.state !== 'conflict' && !own ? [{ label: t('git.restore'), icon: 'i-lucide-undo-2', danger: true, run: () => void onRow(path, 'restore') }] : []),
  ];
}

// --- what the person does to files and folders
// spec: brief/client-app.md#правка-файлов (main repository)
const mayEdit = computed(() => props.session.has('explorer.edit') && sourceRow.value?.edit === true && sourceRow.value.why === undefined && online.value);
const deeds = ref<{ start(kind: 'file' | 'folder' | 'rename' | 'move', at: string): void; askDrop(path: string, folder: boolean): void; moveTo(from: string, to: string): Promise<boolean> } | null>(null);
const edits = computed(() => editsOf(props.session));
const unsaved = (path: string): boolean => source.value !== null && edits.value.of(source.value, path) !== undefined;
useWatched(props.session, () => (source.value === null ? null : { source: source.value, paths: ['', ...(tree.value?.open.value ?? [])] }));
/** `null` — of the source itself */
function edited(path: string | null): MenuItem[] {
  const folder = path === null ? '' : entryOf(path)?.kind === 'folder' ? path : parentOf(path);
  const away = path !== null && git.value?.stateOf(path)?.state === 'deleted';
  return !mayEdit.value ? [] : [
    { label: t('files.newFile'), icon: 'i-lucide-file-plus', run: () => deeds.value?.start('file', folder) },
    { label: t('files.newFolder'), icon: 'i-lucide-folder-plus', run: () => deeds.value?.start('folder', folder) },
    ...(path === null || away ? [] : [
      { label: t('files.rename'), icon: 'i-lucide-pencil', run: () => deeds.value?.start('rename', path) },
      { label: t('files.move'), icon: 'i-lucide-folder-input', run: () => deeds.value?.start('move', path) },
      { label: t('files.drop'), icon: 'i-lucide-trash-2', danger: true, run: () => deeds.value?.askDrop(path, entryOf(path)?.kind === 'folder') },
    ]),
  ];
}
function onEditKey(path: string, what: 'rename' | 'drop'): void {
  if (mayEdit.value && git.value?.stateOf(path)?.state !== 'deleted') {
    if (what === 'rename') {
      deeds.value?.start('rename', path);
    } else {
      deeds.value?.askDrop(path, entryOf(path)?.kind === 'folder');
    }
  }
}
function onMade(path: string, kind: 'file' | 'folder'): void {
  tree.value?.reveal(path);
  refresh();
  selected.value = path;
  if (kind === 'file') {
    open(path, 'stay');
  } else if (!onlyChanged.value) {
    tree.value?.toggle(path, true);
  }
}
function onMoved(from: string, to: string): void {
  tree.value?.reveal(to);
  refresh();
  selected.value = to;
  if (here.value === from) {
    open(to, 'stay');
  }
}

// --- a row dragged: into a folder of this tree, or a file — to a pane
/** what was moved last by a drag: it can be taken back while it is told */
const carried = ref<{ from: string; to: string } | null>(null);
let carriedTimer: ReturnType<typeof setTimeout> | undefined;
const CARRIED_SHOWN = 15_000;
const mayDrag = (path: string): boolean => git.value?.stateOf(path)?.state !== 'deleted' && (mayEdit.value || entryOf(path)?.kind !== 'folder');
function onDrag(path: string, e: DragEvent): void {
  if (source.value !== null) {
    startRowDrag(e, { source: source.value, path });
    if (entryOf(path)?.kind !== 'folder') {
      emit('drag', paneOfFile({ view: 'text', source: source.value, path }), e);
    }
  }
}
const accepts = (folder: string): boolean => mayEdit.value && mayGoInto(source.value, folder);
async function carry(from: string, to: string): Promise<boolean> {
  clearTimeout(carriedTimer);
  carried.value = null;
  return await deeds.value?.moveTo(from, to) === true;
}
async function onDropped(folder: string): Promise<void> {
  const from = rowDrag.value?.path;
  if (from === undefined || !accepts(folder)) {
    return;
  }
  const to = joinPath(folder, nameOfPath(from));
  const at = source.value;
  if (await carry(from, to) && source.value === at) {
    carried.value = { from, to };
    carriedTimer = setTimeout(() => (carried.value = null), CARRIED_SHOWN);
  }
}

const creating = ref(false);
async function create(): Promise<void> {
  if (source.value !== null && !creating.value) {
    creating.value = true;
    const got = await props.session.gitCreate(source.value);
    creating.value = false;
    failedDeed.value = 'error' in got ? got.error : '';
    refresh();
  }
}
function act(id: string): void {
  if (id === 'drop') {
    askDrop();
  } else {
    acts.value?.start(id);
  }
}
defineExpose({ askDrop, act });

function refresh(): void {
  if (source.value === null) {
    void readSources();
  } else {
    tree.value?.refresh();
    git.value?.refresh();
  }
}
// spec: brief/client-app.md#события-панелей (main repository) — the server tells when files of the context changed
watch(() => props.session.agent.value.panels['files:' + props.context], refresh);
// a machine that came back is read again; one that went away leaves its tree as it was
watch([online, () => sourceRow.value?.why] as const, ([now, why]) => {
  if (now && why === undefined) {
    refresh();
  }
});
onMounted(() => window.addEventListener('focus', refresh));
onUnmounted(() => {
  window.removeEventListener('focus', refresh);
  tree.value?.dispose();
  clearTimeout(timer);
  clearTimeout(carriedTimer);
});

const here = computed(() => {
  const f = filePaneOf(props.current);
  return f !== null && f.view !== 'commit' && f.source === source.value ? f.path : null;
});
watch([here, tree], ([path, t]) => {
  if (path !== null && t !== null) {
    t.reveal(path);
    selected.value = path;
  }
}, { immediate: true });

// --- the search by name
let timer: ReturnType<typeof setTimeout> | undefined;
let asked = 0;
watch(query, (text) => {
  clearTimeout(timer);
  const mine = ++asked;
  const wanted = text.trim();
  if (wanted.length < FIND_FROM) {
    found.value = null;
    return;
  }
  timer = setTimeout(() => {
    const at = source.value;
    if (at !== null) {
      void props.session.explorerFind(at, wanted).then((got) => {
        if (mine === asked) {
          found.value = got;
        }
      });
    }
  }, FIND_AFTER);
});
const searching = computed(() => query.value.trim().length >= FIND_FROM);

function open(path: string, how: 'preview' | 'stay' | 'beside'): void {
  if (source.value !== null) {
    emit('open', paneOfFile({ view: 'text', source: source.value, path }), how);
  }
}
/** Something found: a file opens, a folder is shown in the tree. */
function pick(path: string, kind: SourceEntry['kind']): void {
  if (kind === 'folder') {
    query.value = '';
    tree.value?.reveal(path);
    tree.value?.toggle(path, true);
    selected.value = path;
  } else {
    open(path, 'preview');
  }
}

/** What is known of a path: its kind and whether secrets may be kept there; null — nothing any more. */
function entryOf(path: string): Pick<SourceEntry, 'kind' | 'secret'> & { size: number | null } | null {
  const hit = found.value !== null && 'items' in found.value && searching.value ? found.value.items.find(i => i.path === path) : undefined;
  if (hit !== undefined) {
    return { kind: hit.kind, secret: hit.secret, size: null };
  }
  const entry = tree.value?.folders.value.get(parentOf(path))?.entries.find(e => e.name === nameOfPath(path)) as SourceEntry | undefined;
  if (entry !== undefined || !onlyChanged.value) {
    return entry ?? null;
  }
  // a changed file whose folder was not read: whether secrets are kept there is not known, so it is saved from its tab
  return { kind: changedFolders.value.has(path) ? 'folder' : 'file', secret: true, size: null };
}

// spec: brief/client-app.md#панель-файлов (main repository) — меню правой кнопки
function menu(path: string): MenuSections {
  const entry = entryOf(path);
  const at = source.value;
  if (entry === null || at === null) {
    return [];
  }
  const input = activeInput();
  const save = props.download;
  const files: MenuItem[] = entry.kind === 'folder' ? [] : [
    { label: t('files.open'), icon: 'i-lucide-file', run: () => open(path, 'stay') },
    ...(props.beside ? [{ label: t('files.openBeside'), icon: 'i-lucide-columns-2', run: () => open(path, 'beside') }] : []),
    ...(props.session.has('explorer.history') && git.value?.repoOf(path) !== undefined && git.value.stateOf(path)?.state !== 'untracked' && !git.value.ignored(path)
      ? [{ label: t('commits.ofFile'), icon: 'i-lucide-history', run: () => emit('open', paneOfFile({ view: 'history', source: at, path }), 'stay') }] : []),
    // a place of secrets is saved from its tab, after the question there
    ...(save != null && !entry.secret ? [{ label: t('download'), icon: 'i-lucide-download', run: () => save(chatOfSource(at), { name: plainName(path), size: entry.size ?? 0, mime: null, file: path }) }] : []),
  ];
  return [files, deedsOf(path), edited(path), [
    { label: t('files.copyPath'), icon: 'i-lucide-copy', run: () => void copyText(path) },
    { label: t('files.copyName'), icon: 'i-lucide-copy', run: () => void copyText(nameOfPath(path)) },
    ...(input === null ? [] : [{ label: t('files.toInput'), icon: 'i-lucide-text-cursor-input', run: () => {
      input.insert(pathForText(path) + ' ');
      input.focus();
    } }]),
  ], [{ label: t('files.refresh'), icon: 'i-lucide-refresh-cw', run: refresh }]].filter(s => s.length > 0);
}
useMenu(root, (target) => {
  const row = target.at?.closest<HTMLElement>('[data-tree-row], [data-found]');
  const path = row?.dataset.treeRow ?? row?.dataset.found ?? (target.at?.closest('[data-file-tree]') != null ? selected.value : null);
  if (path === null) {
    return [edited(null), [{ label: t('files.refresh'), icon: 'i-lucide-refresh-cw', run: refresh }]].filter(s => s.length > 0);
  }
  selected.value = path;
  return menu(path);
});
</script>

<template>
  <div ref="root" class="flex h-full min-h-0 flex-col" :data-files-panel="context">
    <div class="flex shrink-0 items-center gap-1 px-2 py-1">
      <select v-if="sources.length > 1" :value="source" class="max-w-32 rounded border border-default bg-default px-1 py-1 text-xs" :aria-label="t('files.source')" :title="t('files.source')" data-files-source @change="chooseSource(context, ($event.target as HTMLSelectElement).value)">
        <option v-for="s in sources" :key="s.id" :value="s.id" :disabled="s.why !== undefined && s.id !== source">{{ sourceName(s) }}</option>
      </select>
      <SearchField v-model="query" class="flex-1" :placeholder="t('files.find')" name="files-search" />
      <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-refresh-cw" :aria-label="t('files.refresh')" :title="t('files.refresh')" data-files-refresh @click="refresh" />
    </div>
    <div v-if="repos.length > 0" class="mx-2 mb-1 flex shrink-0 rounded border border-default text-xs" role="group" :aria-label="t('files.title')">
      <button
        v-for="m in (['all', 'changed'] as const)" :key="m" type="button" class="flex-1 truncate px-2 py-0.5" :class="onlyChanged === (m === 'changed') ? 'bg-elevated font-medium text-highlighted' : 'text-muted hover:text-default'"
        :aria-pressed="onlyChanged === (m === 'changed')" :data-files-mode="m" @click="setLook({ changed: m === 'changed' })"
      >
        {{ t('git.' + m) }}
      </button>
    </div>
    <p v-if="!online" class="shrink-0 px-3 py-0.5 text-xs text-warning" role="status">{{ t('state.offline') }}</p>
    <p v-else-if="sourceRow?.why !== undefined" class="shrink-0 px-3 py-0.5 text-xs text-warning" role="status" data-files-why>{{ sourceName(sourceRow) }}</p>
    <p v-if="failed !== '' || (tree !== null && tree.error.value !== '')" class="shrink-0 px-3 py-0.5 text-xs text-error" role="alert" data-files-error>{{ failed || tree?.error.value }}</p>
    <div v-if="searching" class="min-h-0 flex-1 overflow-y-auto" data-files-found>
      <p v-if="found === null" class="px-3 py-1 text-sm text-muted">{{ t('loading') }}</p>
      <p v-else-if="'error' in found" class="px-3 py-1 text-sm text-error" role="alert">{{ found.error }}</p>
      <template v-else>
        <p v-if="found.items.length === 0" class="px-3 py-1 text-sm text-muted">{{ t('text.none') }}</p>
        <button v-for="i in found.items" :key="i.path" type="button" class="flex w-full items-center gap-1.5 px-3 py-0.5 text-start text-[13px] hover:bg-elevated" :data-found="i.path" @click="pick(i.path, i.kind)">
          <FileIcon :path="i.path" :kind="i.kind" /><span class="shrink-0">{{ plainName(i.path) }}</span>
          <span class="min-w-0 truncate text-xs text-muted">{{ parentOf(i.path).split('/').map(plainName).join('/') }}</span>
        </button>
        <p v-if="found.more" class="px-3 py-1 text-xs text-muted">{{ t('files.foundMore') }}</p>
      </template>
    </div>
    <p v-else-if="nothing" class="flex-1 px-3 py-1 text-sm text-muted" data-git-nothing>{{ t('git.none') }}</p>
    <FileTree
      v-else-if="tree !== null" class="min-h-0 flex-1" :folders="folders" :open="opened" :look="lookOf" :selected="selected" :label="t('files.title')" :may-drag="mayDrag" :accepts="accepts"
      @drag="onDrag" @dropped="onDropped" @toggle="toggle" @select="selected = $event" @retry="tree.retry" @open="(path, stay) => open(path, stay ? 'stay' : 'preview')" @rename="onEditKey($event, 'rename')" @drop="onEditKey($event, 'drop')"
    >
      <template #end="{ row }">
        <span v-if="'entry' in row && row.kind !== 'folder' && unsaved(row.path)" class="shrink-0 text-warning" role="img" :title="t('files.unsaved')" :aria-label="t('files.unsaved')" data-row-unsaved>●</span>
        <button
          v-if="onlyChanged && mayAct && 'entry' in row && git?.stateOf(row.path) !== undefined" type="button" tabindex="-1" class="flex shrink-0 rounded p-0.5 text-dimmed hover:bg-elevated hover:text-default" :title="t(git.stateOf(row.path)?.staged === 'all' ? 'git.unstage' : 'git.stage')"
          :aria-label="t(git.stateOf(row.path)?.staged === 'all' ? 'git.unstage' : 'git.stage')" data-git-put @click.stop="onRow(row.path, git?.stateOf(row.path)?.staged === 'all' ? 'unstage' : 'stage')"
        >
          <UIcon :name="git.stateOf(row.path)?.staged === 'all' ? 'i-lucide-minus' : 'i-lucide-plus'" class="size-3.5" />
        </button>
        <span v-if="'entry' in row && row.entry.repo && repos.find(r => r.path === row.path) !== undefined" class="flex max-w-24 shrink-0 items-center gap-0.5 truncate text-xs text-dimmed" :title="t('git.repo')">
          <UIcon name="i-lucide-git-branch" class="size-3 shrink-0" /><span class="truncate">{{ plainText(repos.find(r => r.path === row.path)?.branch ?? '') }}</span>
        </span>
      </template>
    </FileTree>
    <p v-else-if="failed === ''" class="flex-1 px-3 py-1 text-sm text-muted">{{ t('loading') }}</p>
    <p v-if="carried !== null" class="flex shrink-0 items-center gap-2 px-3 py-0.5 text-xs text-muted" role="status" data-files-carried>
      <span class="min-w-0 truncate" :title="plainText(carried.to)">{{ fill('files.carried', { name: plainName(nameOfPath(carried.to)), folder: '/' + plainText(parentOf(carried.to)) }) }}</span>
      <button type="button" class="shrink-0 text-primary hover:underline" data-files-back @click="carry(carried.to, carried.from)">{{ t('files.carryBack') }}</button>
    </p>
    <p v-if="more" class="shrink-0 px-3 py-0.5 text-xs text-warning" role="status">{{ t('git.more') }}</p>
    <p v-if="failedDeed !== '' || (git !== null && git.error.value !== '')" class="shrink-0 px-3 py-0.5 text-xs text-error" role="alert" data-git-error>{{ failedDeed || git?.error.value }}</p>
    <GitActs v-if="mayAct && repo !== undefined && source !== null" ref="acts" :key="source + '\n' + repo.path" :session="session" :source="source" :repo="repo" :open="onlyChanged" @done="git?.refresh()" />
    <div v-if="git !== null && git.known.value && (repo !== undefined || git.make.value)" class="flex min-h-7 shrink-0 flex-wrap items-center gap-x-2 border-t border-default px-2 text-xs text-muted" data-git-bar>
      <template v-if="repo !== undefined">
        <span class="flex min-w-24 flex-1 items-center gap-1" :title="t('git.repo') + ': ' + (repo.path === '' ? '/' : plainText(repo.path))">
          <UIcon name="i-lucide-git-branch" class="size-3.5 shrink-0" /><span class="truncate"><template v-if="repo.path !== ''">{{ plainName(repo.path) }} · </template>{{ branch }}</span>
        </span>
        <span v-if="!mayAct && repo.status !== null && repo.status.ahead + repo.status.behind > 0" class="shrink-0 tabular-nums" :title="fill('git.ahead', { ahead: repo.status.ahead, behind: repo.status.behind })">↑{{ repo.status.ahead }} ↓{{ repo.status.behind }}</span>
        <span v-if="repo.status !== null" class="flex shrink-0 items-center gap-0.5 tabular-nums" role="img" :title="changedWords" :aria-label="changedWords" data-git-count><UIcon name="i-lucide-file-diff" class="size-3.5" />{{ repo.status.items.length + (repo.status.more ? '+' : '') }}</span>
        <GitButtons v-if="mayAct" :repo="repo" :busy="acts?.busy" :bare="acts?.bare" @act="act" />
        <RowMenu v-if="barActions.length > 0" :label="t('git.actions')" :actions="barActions" @act="act" />
      </template>
      <template v-else>
        <span class="truncate">{{ t('git.noRepo') }}</span>
        <UButton class="ms-auto" size="xs" color="neutral" variant="ghost" icon="i-lucide-git-branch-plus" :loading="creating" data-git-create @click="create">{{ t('git.create') }}</UButton>
      </template>
    </div>
    <FileDeeds v-if="mayEdit && source !== null" ref="deeds" :key="source" :session="session" :source="source" @made="onMade" @moved="onMoved" @dropped="refresh" />
    <ConfirmDialog v-if="dropping !== null" open :title="t('git.drop')" :text="dropping.text" :action="t('git.drop')" danger :error="dropping.error" :busy="dropping.busy" @confirm="drop" @cancel="dropping = null" />
  </div>
</template>
