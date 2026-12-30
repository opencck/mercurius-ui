<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { copyText } from '../app/copy.js';
import { isAudio, isAudioType, isImage, isImageType, isVideoType, MAX_TEXT, textOf, type Images } from '../app/images.js';
import { factsOf } from '../app/parts.js';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import { chatOfSource, paneOfFile, type FilePane } from '../panes/panes.js';
import { contextOfSource, isHash, type FileRef, type GitBlame, type SourceFile } from '../protocol/index.js';
import { fill } from '../chat/words.js';
import { observeLayoutRect } from '../app/feed.js';
import ChangesView from './ChangesView.vue';
import { fits, marksOf, parsePatch, partAt, removedBlock, type Changes } from './changes.js';
import { linesOf } from '@opencck/mercurius-editor';
import CodeView from './CodeView.vue';
import { takeCompared, type Compared } from './compare.js';
import ConfirmDialog from '../chat/ConfirmDialog.vue';
import { asidesOf, commitAt } from './authors.js';
import { beganOf, editsOf, sameLines, sumOf, type Began } from './edits.js';
import FileIcon from './FileIcon.vue';
import { pathInRepo, shareGit, type GitPlace } from './git.js';
import { setLook, useLook } from './look.js';
import { plainName, plainText } from './names.js';
import { useSources } from './source.js';
import { parentOf } from './tree.js';
import { useWatched } from './watching.js';
import '../chat/words.js';
import '../console/words.js';
import '../viewer/words.js';
import './files.css';
import './words.js';

// A file of a source on its tab: a text with the colours of its language, a picture, a sound, a video; anything else is
// a card with what is known of it. A place of secrets is shown only after a question, and the answer lives as long as
// the tab shows this file. Nothing of the file is run, and its bytes are kept nowhere else. A file git says is changed
// opens with its changes; they are drawn over the text only when they fit it.
// spec: brief/client-app.md#вкладка-файла-и-редактор (main repository)
// spec: brief/client-app.md#места-секретов-в-обозревателе (main repository)
const props = defineProps<{
  session: Session;
  file: FilePane;
  images?: Images | undefined;
  download?: ((chat: string, file: FileRef) => void) | null | undefined;
  /** the file was asked for with the keyboard: it takes the focus */
  focus?: boolean;
}>();
const emit = defineEmits<{ open: [pane: string, how: 'preview' | 'stay' | 'beside'] }>();

type Shown = { kind: 'reading' | 'ask' | 'card' } | { kind: 'failed'; error: string } | { kind: 'text'; text: string; bytes: Uint8Array } | { kind: 'image' | 'audio' | 'video'; url: string };
const shown = shallowRef<Shown>({ kind: 'reading' });
const known = shallowRef<SourceFile | null>(null);
const agreed = ref(false);
const full = ref(false);
const copied = ref(false);
/** the browser did not give the clipboard to the menu: the keys paste without asking */
const refused = ref(false);
/** why the file on screen could not be read again; '' — it could */
const stale = ref('');
const code = ref<{ focus(): void; goTo(line: number): unknown } | null>(null);
let turn = 0;
let address: string | null = null;
/** a file that changes all the time is read again at most this often, ms */
const AGAIN_EVERY = 3000;
let readAt = -Infinity;
let timer: ReturnType<typeof setTimeout> | null = null;

function show(next: Shown): void {
  if (address !== null) {
    URL.revokeObjectURL(address);
    address = null;
  }
  if ('url' in next) {
    address = next.url;
  }
  shown.value = next;
}

/** what the page can draw of the bytes: by the type the agent told from them, never by the name alone */
async function contentOf(file: SourceFile): Promise<Shown> {
  const images = props.images;
  if (images === undefined || file.url === null) {
    return { kind: 'card' };
  }
  if (file.kind !== 'binary') {
    const blob = file.size > MAX_TEXT ? null : await images.blobAt(file.url, 'text');
    const bytes = blob === null ? null : new Uint8Array(await blob.arrayBuffer());
    const text = bytes === null ? null : textOf(bytes);
    return bytes === null || text === null ? { kind: 'card' } : { kind: 'text', text, bytes };
  }
  if (!isImage(file.path, null) && !isAudio({ name: file.path, mime: null }) && !/\.(mp4|webm|m4v)$/i.test(file.path)) {
    return { kind: 'card' };
  }
  const blob = await images.blobAt(file.url);
  const kind = blob === null ? null : isImageType(blob.type) ? 'image' : isVideoType(blob.type) ? 'video' : isAudioType(blob.type) ? 'audio' : null;
  return blob === null || kind === null ? { kind: 'card' } : { kind, url: URL.createObjectURL(blob) };
}

/** `again` — the file on screen is read anew: it stays until something else is there; `sure` — even if it looks the same */
async function read(again = false, sure = false): Promise<void> {
  const mine = ++turn;
  readAt = Date.now();
  if (!again) {
    stale.value = '';
    show({ kind: 'reading' });
    known.value = null;
  }
  const got = await props.session.explorerRead(props.file.source, props.file.path, agreed.value);
  if (mine !== turn) {
    return;
  }
  if ('error' in got) {
    if (got.error === t('files.error.file')) {
      edits.value.seen(props.file.source, props.file.path, null);
    }
    // what is on screen stays, with a word that it may be old
    if (again && known.value !== null) {
      stale.value = got.error;
    } else {
      show({ kind: 'failed', error: got.error });
    }
    return;
  }
  stale.value = '';
  const before = known.value;
  if (again && !sure && before !== null && before.size === got.size && before.modified === got.modified && before.consent === got.consent) {
    return;
  }
  if (got.consent && !agreed.value) {
    known.value = got;
    show({ kind: 'ask' });
    return;
  }
  const next = await contentOf(got);
  if (mine !== turn) {
    if ('url' in next) {
      URL.revokeObjectURL(next.url);
    }
    return;
  }
  known.value = got;
  show(next);
}

/** Several changes in a row are one reading. */
function readAgain(): void {
  timer ??= setTimeout(() => {
    timer = null;
    void read(known.value !== null);
  }, Math.max(0, readAt + AGAIN_EVERY - Date.now()));
}

// --- what the person changes: kept beside the tab until it is saved
// spec: brief/client-app.md#правка-файлов (main repository)
const edits = computed(() => editsOf(props.session));
const edit = computed(() => edits.value.of(props.file.source, props.file.path));
const editing = ref(false);
/** what lies on the disk, ready to be saved over; null — not read yet, or it cannot be put together again */
const began = shallowRef<Began | null>(null);
const cannot = ref(false);
const discarding = ref(false);
const { rows: sources } = useSources(props.session, () => contextOfSource(props.file.source) ?? '');
const mayEdit = computed(() => props.session.has('explorer.edit') && sources.value.find(s => s.id === props.file.source)?.edit === true);
/** a tap shows a text and must not bring up the keyboard: there it is the button that starts the editing */
const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
/** the lines of what was read. The same text read again is the same lines: the caret and the steps back stay */
const text = shallowRef<readonly string[] | null>(null);
watch(shown, (now) => {
  const next = now.kind === 'text' ? linesOf(now.text) : null;
  text.value = next === null ? null : [began.value?.lines, text.value].find(l => l != null && sameLines(l, next)) ?? next;
  if (began.value !== null && began.value.lines !== text.value) {
    began.value = null;
  }
}, { flush: 'sync' });
let sums = 0;
watch([shown, () => editing.value || edit.value !== undefined || mayEdit.value] as const, async ([now, on]) => {
  const mine = ++sums;
  if (now.kind !== 'text' || !on) {
    return;
  }
  const [got, sum] = [await beganOf(now.bytes, agreed.value), await sumOf(now.bytes)];
  if (mine === sums) {
    began.value = got === null ? null : { ...got, lines: [text.value].find(l => l !== null && sameLines(l, got.lines)) ?? got.lines };
    cannot.value = got === null;
    if (sum !== null) {
      edits.value.seen(props.file.source, props.file.path, sum);
    }
  }
}, { flush: 'sync' });
function startEdit(): void {
  if (editing.value && edit.value === undefined) {
    [editing.value, cannot.value] = [false, false];
    return;
  }
  [editing.value, chosen.value] = [true, 'file'];
  // the tab stays: the next file does not take it
  emit('open', paneOfFile({ view: 'text', source: props.file.source, path: props.file.path }), 'stay');
}
/** the lines on the screen: what was typed, else what was read; null — there is no text */
const typed = computed(() => (shown.value.kind === 'ask' || shown.value.kind === 'reading' ? null
  : edit.value?.now ?? (shown.value.kind === 'text' ? began.value?.lines ?? text.value : null)));
/** what is typed goes into the text: no button is to be pressed first */
const takesTyping = computed(() => edit.value !== undefined || (began.value !== null && (editing.value || (mayEdit.value && !COARSE))));
// the caret goes into the text as soon as it may be typed in
watch(() => editing.value && takesTyping.value, (on) => {
  if (on) {
    code.value?.focus();
  }
}, { flush: 'post' });
function onChange(now: readonly string[]): void {
  const from = edit.value ?? began.value;
  if (from === null) {
    return;
  }
  edits.value.change(props.file.source, props.file.path, now, from);
  if (!editing.value) {
    [editing.value, chosen.value] = [true, 'file'];
    emit('open', paneOfFile({ view: 'text', source: props.file.source, path: props.file.path }), 'stay');
  }
}
async function save(over = false): Promise<void> {
  if (edit.value === undefined || edit.value.saving) {
    return;
  }
  const { source, path } = props.file;
  const here = (): boolean => props.file.source === source && props.file.path === path;
  await edits.value.save(source, path, over, (lies) => {
    if (here()) {
      [editing.value, began.value] = [true, lies];
    }
  });
  if (!here()) {
    return;
  }
  // written or refused: what lies there now is another text than the one that was read
  void read(known.value !== null, true);
}
function discard(): void {
  discarding.value = false;
  edits.value.drop(props.file.source, props.file.path);
}
function onKey(e: KeyboardEvent): void {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'KeyS') {
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) {
      void save();
    }
  }
}
useWatched(props.session, () => ({ source: props.file.source, paths: [parentOf(props.file.path)] }));

watch(() => props.file.source + '\n' + props.file.path, () => {
  [editing.value, began.value, cannot.value, discarding.value] = [false, null, false, false];
  agreed.value = false;
  full.value = false;
  void read();
}, { immediate: true });
// spec: brief/client-app.md#события-панелей (main repository) — the server tells when files of the context changed
watch([() => props.session.agent.value.panels['files:' + (contextOfSource(props.file.source) ?? '')], () => props.session.agent.value.connection === 'online'] as const, ([, online]) => {
  if (online) {
    readAgain();
    git.value?.refresh();
  }
});
onBeforeUnmount(() => {
  turn++;
  clearTimeout(timer ?? undefined);
  show({ kind: 'reading' });
});

// --- git: what changed in the file, against what, and how it is drawn
// spec: brief/client-app.md#git-в-обозревателе (main repository)
const git = shallowRef<GitPlace | null>(null);
let leave: (() => void) | undefined;
watch([() => props.file.source, () => props.session.has('explorer.git')] as const, ([source]) => {
  leave?.();
  const got = shareGit(props.session, source);
  git.value = got?.place ?? null;
  const done = got?.place.use(repo => got.place.repoOf(props.file.path)?.path === repo);
  leave = () => {
    done?.();
    got?.release();
  };
}, { immediate: true });
onBeforeUnmount(() => leave?.());

const repo = computed(() => git.value?.repoOf(props.file.path));
const state = computed(() => git.value?.stateOf(props.file.path));
const base = ref('head');
/** the commit the file is compared with, asked for in its history */
const compared = ref<Compared | null>(null);
const isSnapshot = (v: string): boolean => /^\d+$/.test(v) && !isHash(v);
const changes = shallowRef<Changes | null>(null);
/** instead of the changes: why there are none to draw */
const note = ref('');
const asks = ref(false);
let patch = '';
/** chosen by the person; null — by what git said of the file first */
const chosen = ref<'file' | 'changes' | null>(null);
const opensChanged = ref<boolean | null>(null);
/** git says it is away, and so it could not be read */
const gone = computed(() => state.value?.state === 'deleted' && (shown.value.kind === 'failed' || stale.value !== ''));
const mode = computed(() => chosen.value ?? (edit.value !== undefined ? 'file' : opensChanged.value === true && (gone.value || shown.value.kind === 'text') ? 'changes' : 'file'));
/** the text on the screen is the one on the disk: only then what git says of its lines is drawn */
const asIs = computed(() => edit.value === undefined);

let diffTurn = 0;
async function readChanges(): Promise<void> {
  const mine = ++diffTurn;
  const at = repo.value;
  const path = at === undefined ? null : pathInRepo(at.path, props.file.path);
  const older = isSnapshot(base.value) || isHash(base.value);
  // a file git does not track has no old version, but in a snapshot or a commit it may have one
  if (at?.status == null || path === null || shown.value.kind === 'ask' || shown.value.kind === 'reading' || (!older && (state.value === undefined || state.value.state === 'untracked'))) {
    [changes.value, note.value, asks.value, patch] = [null, '', false, ''];
    return;
  }
  const got = await props.session.gitDiff(props.file.source, at.path, path, base.value, agreed.value, ...(isHash(base.value) && compared.value !== null && compared.value.from !== path ? [{ from: compared.value.from }] : []));
  if (mine !== diffTurn) {
    return;
  }
  asks.value = !('error' in got) && got.consent;
  if ('error' in got || got.consent || got.cut || got.binary || got.state === 'same' || got.patch === '') {
    [changes.value, patch] = [null, ''];
    note.value = 'error' in got ? got.error : got.consent ? '' : got.cut ? t('git.cut') : got.binary ? t('git.binary') : t('git.same');
    return;
  }
  const next = parsePatch(got.patch);
  // the file was written to between the two readings: it is read once more
  if (next !== null && text.value !== null && base.value !== 'staged' && !fits(next, text.value)) {
    await read(true);
    if (mine !== diffTurn) {
      return;
    }
  }
  note.value = next === null ? t('git.same') : '';
  if (patch !== got.patch || next === null) {
    [changes.value, patch] = [next, got.patch];
    revealed.value = new Set();
  }
}
watch(() => props.file.source + '\n' + props.file.path, () => {
  [base.value, chosen.value, opensChanged.value, changes.value, note.value, asks.value, patch] = ['head', null, null, null, '', false, ''];
  revealed.value = new Set();
  compared.value = null;
  git.value?.fill();
});
watch(() => takeCompared(props.session, props.file.source, props.file.path), (to) => {
  if (to !== null) {
    [compared.value, base.value, chosen.value] = [to, to.hash, 'changes'];
  }
}, { immediate: true });
watch([() => repo.value?.status, () => props.file.path], ([status]) => {
  if (status != null && opensChanged.value === null) {
    opensChanged.value = state.value !== undefined && state.value.state !== 'untracked';
  }
  if (status != null && isSnapshot(base.value) && !status.snapshots.some(s => String(s.id) === base.value)) {
    base.value = 'head';
  }
}, { immediate: true, flush: 'post' });
watch([() => repo.value?.status, base, shown, () => props.file.path], () => void readChanges(), { immediate: true, flush: 'post' });

/** the text the changes fit; null — only the changed places can be drawn */
const under = computed(() => {
  const lines = gone.value ? [''] : text.value;
  return changes.value !== null && lines !== null && fits(changes.value, lines) ? lines : null;
});
const drawsChanges = computed(() => mode.value === 'changes' && changes.value !== null && shown.value.kind !== 'ask');
const tools = computed(() => repo.value?.status != null && shown.value.kind !== 'ask' && ((state.value !== undefined && state.value.state !== 'untracked') || repo.value.status.snapshots.length > 0 || compared.value !== null));
const bases = computed(() => [
  { value: 'head', label: t('git.base.head') }, { value: 'index', label: t('git.base.index') },
  ...(state.value?.staged == null ? [] : [{ value: 'staged', label: t('git.base.staged') }]),
  ...(compared.value === null ? [] : [{ value: compared.value.hash, label: fill('git.base.commit', { hash: compared.value.hash.slice(0, 8) }) }]),
  ...(repo.value?.status?.snapshots ?? []).map(s => ({
    value: String(s.id), label: fill('git.base.snapshot', { time: new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(s.at * 1000)) }) + (s.reason === '' ? '' : ' · ' + plainText(s.reason).slice(0, 60)),
  })),
]);

const look = useLook();
const box = ref<HTMLElement | null>(null);
const width = ref(0);
/** px: two texts side by side */
const TWO = 560;
let unwatch: (() => void) | undefined;
onMounted(() => {
  unwatch = observeLayoutRect(box.value, r => (width.value = r.width));
});
onBeforeUnmount(() => unwatch?.());
const wide = computed(() => width.value >= TWO);
const view = computed(() => (mode.value === 'file' ? 'file' : look.value.split && wide.value && !gone.value ? 'split' : 'unified'));
function choose(v: 'file' | 'unified' | 'split'): void {
  chosen.value = v === 'file' ? 'file' : 'changes';
  if (v !== 'file') {
    setLook({ split: v === 'split' });
  }
}

/** parts whose old lines stand open in the text, by their first line */
const revealed = ref(new Set<number>());
const marks = computed(() => (!asIs.value || changes.value === null || under.value === null || gone.value ? new Map() : marksOf(changes.value, under.value.length)));
const oldLines = computed(() => (!asIs.value || under.value === null ? [] : (changes.value?.parts ?? []).filter(p => p.removed.length > 0 && revealed.value.has(p.before)).map(removedBlock)));
function reveal(line: number): void {
  const part = changes.value === null || under.value === null ? undefined : partAt(changes.value, line, under.value.length);
  if (part !== undefined) {
    const next = new Set(revealed.value);
    if (!next.delete(part.before)) {
      next.add(part.before);
    }
    revealed.value = next;
  }
}
const drawn = ref<{ focus(): void; step(by: 1 | -1): void } | null>(null);
let stepAt = -1;
function step(by: 1 | -1): void {
  if (drawn.value !== null) {
    drawn.value.step(by);
    return;
  }
  const parts = changes.value?.parts ?? [];
  if (parts.length > 0 && under.value !== null) {
    stepAt = stepAt === -1 && by === -1 ? parts.length - 1 : (stepAt + by + parts.length) % parts.length;
    void code.value?.goTo(Math.min(parts[stepAt]!.after, under.value.length - 1));
  }
}

function agree(): void {
  agreed.value = true;
  void read();
}
watch([() => props.focus === true, code, drawn], ([focus, editor, over]) => {
  if (focus) {
    (over ?? editor)?.focus();
  }
}, { flush: 'post' });
function onRefused(): void {
  refused.value = true;
  setTimeout(() => (refused.value = false), 6000);
}
async function copyPath(): Promise<void> {
  copied.value = await copyText(props.file.path);
  setTimeout(() => (copied.value = false), 1500);
}
const saved = computed<FileRef>(() => ({ name: plainName(props.file.path), size: known.value?.size ?? 0, mime: null, file: props.file.path }));
const facts = computed(() => (known.value === null ? '' : factsOf(saved.value, t('console.units')).filter(Boolean).join(' · ')));
const saves = computed(() => props.download != null && known.value !== null && (!known.value.secret || agreed.value));
const hasHistory = computed(() => props.session.has('explorer.history') && repo.value !== undefined && repo.value.path !== props.file.path && state.value?.state !== 'untracked');

// --- who wrote the lines
// spec: brief/client-app.md#авторы-строк (main repository)
const authors = ref(false);
const blame = shallowRef<GitBlame | null>(null);
const noBlame = ref('');
const canAuthors = computed(() => hasHistory.value && git.value?.branches.value === true && shown.value.kind === 'text' && edit.value === undefined && !editing.value);
let blameTurn = 0;
watch([authors, canAuthors, shown, () => repo.value?.status?.head ?? '', () => props.file.source + '\n' + props.file.path] as const, async ([on, may, , , pane], [, , , , before]) => {
  const mine = ++blameTurn;
  if (pane !== before) {
    [authors.value, blame.value, noBlame.value] = [false, null, ''];
    return;
  }
  const at = repo.value;
  const path = at === undefined ? null : pathInRepo(at.path, props.file.path);
  if (!on || !may || at === undefined || path === null) {
    [blame.value, noBlame.value] = [null, ''];
    return;
  }
  const got = await props.session.gitBlame(props.file.source, at.path, path, agreed.value);
  if (mine === blameTurn) {
    [blame.value, noBlame.value] = 'error' in got ? [null, got.error] : got.consent ? [null, ''] : [got, got.late ? t('git.authors.late') : ''];
  }
});
function showAuthors(): void {
  authors.value = !authors.value;
  if (authors.value) {
    chosen.value = 'file';
  }
}
const asides = computed(() => (blame.value === null || !canAuthors.value ? null : asidesOf(blame.value)));
function openAuthor(line: number): void {
  const hash = blame.value === null ? null : commitAt(blame.value, line);
  if (hash !== null) {
    emit('open', paneOfFile({ view: 'commit', hash, source: props.file.source, path: props.file.path }), 'stay');
  }
}
const folders = computed(() => props.file.path.split('/').slice(0, -1).map(p => plainName(p)));
</script>

<template>
  <div ref="box" class="flex h-full min-h-0 flex-col" :data-file-view="file.path" :data-file-shown="shown.kind" @keydown="onKey">
    <div class="flex shrink-0 items-center gap-1.5 border-b border-default px-2 py-0.5 text-xs text-muted" data-file-head>
      <FileIcon :path="file.path" />
      <button type="button" class="min-w-0 flex-1 truncate text-start hover:text-default" :title="t(copied ? 'files.copied' : 'files.copyPath')" data-file-path @click="copyPath">
        <span v-for="(f, i) in folders" :key="i">{{ f }}<span class="text-dimmed">/</span></span><span class="text-default">{{ plainName(file.path) }}</span>
      </button>
      <UIcon v-if="file.source.startsWith('machine:')" name="i-lucide-laptop" class="size-3.5 shrink-0" role="img" :title="t('files.onMachine')" :aria-label="t('files.onMachine')" data-file-machine />
      <span v-if="copied" class="shrink-0" role="status">{{ t('files.copied') }}</span>
      <span v-if="refused" class="min-w-0 truncate text-warning" role="status" :title="t('files.pasteRefused')" data-file-refused>{{ t('files.pasteRefused') }}</span>
      <span class="hidden shrink-0 sm:inline">{{ facts }}</span>
      <span v-if="edit !== undefined" class="shrink-0 text-warning" role="status" data-file-unsaved>● {{ t('files.unsaved') }}</span>
      <UButton v-if="edit !== undefined" size="xs" color="neutral" variant="ghost" icon="i-lucide-undo-2" :aria-label="t('files.discard')" :title="t('files.discard')" data-file-discard @click="discarding = true" />
      <UButton v-if="edit !== undefined" size="xs" icon="i-lucide-save" :loading="edit.saving" :disabled="edit.other !== null || edit.gone" :title="t('save') + ' (Ctrl+S)'" data-file-save @click="save()">{{ t('save') }}</UButton>
      <UButton
        v-if="mayEdit && edit === undefined && (shown.kind === 'text' || editing)" size="xs" color="neutral" :variant="editing ? 'soft' : 'ghost'" icon="i-lucide-pencil" :aria-label="t(editing ? 'files.editDone' : 'files.edit')" :title="t(editing ? 'files.editDone' : 'files.edit')"
        :aria-pressed="editing" data-file-edit @click="startEdit"
      />
      <UButton v-if="canAuthors" size="xs" color="neutral" :variant="authors ? 'soft' : 'ghost'" icon="i-lucide-user-pen" :aria-label="t('git.authors')" :title="t('git.authors')" :aria-pressed="authors" data-file-authors @click="showAuthors" />
      <UButton v-if="hasHistory" size="xs" color="neutral" variant="ghost" icon="i-lucide-history" :aria-label="t('commits.ofFile')" :title="t('commits.ofFile')" data-file-history @click="emit('open', paneOfFile({ view: 'history', source: file.source, path: file.path }), 'stay')" />
      <UButton v-if="saves" size="xs" color="neutral" variant="ghost" icon="i-lucide-download" :aria-label="t('download')" :title="t('download')" data-file-download @click="download!(chatOfSource(file.source, agreed), saved)" />
    </div>
    <div v-if="tools" class="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-default px-2 py-1 text-xs" data-git-tools>
      <div class="flex rounded border border-default" role="group" :aria-label="t('git.view')">
        <button
          v-for="v in (['file', 'unified', 'split'] as const)" :key="v" type="button" class="px-2 py-0.5 disabled:opacity-50" :class="view === v ? 'bg-elevated font-medium text-highlighted' : 'text-muted hover:text-default'"
          :aria-pressed="view === v" :disabled="(v === 'split' && (!wide || gone)) || (v === 'file' && gone)" :data-git-view="v" @click="choose(v)"
        >
          {{ t('git.view.' + v) }}
        </button>
      </div>
      <select v-model="base" class="max-w-48 min-w-0 rounded border border-default bg-default px-1 py-0.5" :aria-label="t('git.base')" :title="t('git.base')" data-git-base>
        <option v-for="b in bases" :key="b.value" :value="b.value">{{ b.label }}</option>
      </select>
      <template v-if="changes !== null">
        <span class="tabular-nums" :title="fill('git.lines', { added: changes.added, removed: changes.removed })"><span class="m-git-added">+{{ changes.added }}</span> <span class="m-git-deleted">−{{ changes.removed }}</span></span>
        <span class="ms-auto flex">
          <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-arrow-up" :aria-label="t('git.previousChange')" :title="t('git.previousChange')" data-git-previous @click="step(-1)" />
          <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-arrow-down" :aria-label="t('git.nextChange')" :title="t('git.nextChange')" data-git-next @click="step(1)" />
        </span>
      </template>
      <span v-else-if="note !== '' && mode === 'changes'" class="text-muted" role="status" data-git-note>{{ note }}</span>
    </div>
    <div v-if="edit !== undefined && (edit.other !== null || edit.gone)" class="flex shrink-0 flex-wrap items-center gap-2 border-b border-default bg-warning/10 px-2 py-1 text-xs" role="alert" data-file-clash>
      <span class="min-w-0 flex-1">{{ t(edit.gone ? 'files.goneOnDisk' : 'files.changedOnDisk') }}</span>
      <UButton size="xs" color="neutral" variant="soft" data-file-take @click="discarding = true">{{ t(edit.gone ? 'files.discard' : 'files.takeDisk') }}</UButton>
      <UButton size="xs" color="warning" variant="soft" :loading="edit.saving" data-file-over @click="save(true)">{{ t(edit.gone ? 'files.writeAgain' : 'files.writeOver') }}</UButton>
    </div>
    <p v-if="edit !== undefined && edit.error !== ''" class="shrink-0 px-2 py-0.5 text-xs text-error" role="alert" data-file-save-error>{{ edit.error }}</p>
    <p v-if="editing && cannot && edit === undefined" class="shrink-0 px-2 py-0.5 text-xs text-warning" role="alert" data-file-cannot>{{ t('files.cannotEdit') }}</p>
    <p v-if="noBlame !== ''" class="shrink-0 px-2 py-0.5 text-xs text-warning" role="status" data-file-no-authors>{{ noBlame }}</p>
    <p v-if="stale !== '' && !gone && !edit?.gone" class="shrink-0 px-2 py-0.5 text-xs text-warning" role="alert" data-file-stale>{{ stale }}</p>
    <div class="flex min-h-0 flex-1 flex-col">
      <ChangesView v-if="drawsChanges" ref="drawn" class="min-h-0 flex-1" :path="file.path" :changes="changes!" :lines="under" :split="view === 'split'" :gone="gone && under !== null" />
      <CodeView v-else-if="typed !== null && (edit !== undefined || !gone)" ref="code" class="min-h-0 flex-1" :lines="typed" :editable="takesTyping" :path="file.path" :marks="marks" :asides="asides" :blocks="oldLines" @mark="reveal" @aside="openAuthor" @change="onChange" @refused="onRefused" />
      <div v-else-if="shown.kind === 'image'" class="flex min-h-0 flex-1 overflow-auto p-2">
        <button type="button" class="m-auto flex" :class="full ? '!cursor-zoom-out' : 'max-h-full max-w-full !cursor-zoom-in'" :title="t('viewer.fit')" :aria-pressed="full" data-file-image @click="full = !full">
          <img :src="shown.url" :alt="plainName(file.path)" :class="full ? 'max-w-none' : 'max-h-full max-w-full object-contain'" draggable="false">
        </button>
      </div>
      <audio v-else-if="shown.kind === 'audio'" :src="shown.url" controls class="m-auto w-full max-w-md p-3" />
      <video v-else-if="shown.kind === 'video'" :src="shown.url" controls playsinline class="m-auto max-h-full max-w-full" />
      <p v-else-if="shown.kind === 'reading'" class="m-auto text-sm text-muted">{{ t('loading') }}</p>
      <div v-else class="m-auto max-w-sm p-6 text-center text-sm" data-file-card>
        <p class="font-medium break-all">{{ plainName(file.path) }}</p>
        <template v-if="shown.kind === 'ask' || (gone && asks)">
          <p class="my-3 text-muted">{{ t('files.askSecret') }}</p>
          <UButton size="sm" color="warning" variant="soft" icon="i-lucide-lock-open" data-file-agree @click="agree">{{ t('files.showSecret') }}</UButton>
        </template>
        <p v-else-if="gone" class="mt-2 text-muted">{{ note === '' ? t('git.state.deleted') : note }}</p>
        <template v-else-if="shown.kind === 'failed'">
          <p class="my-3 text-muted" role="alert">{{ shown.error }}</p>
          <UButton size="sm" color="neutral" variant="soft" icon="i-lucide-refresh-cw" data-file-again @click="read()">{{ t('files.refresh') }}</UButton>
        </template>
        <template v-else>
          <p v-if="facts !== ''" class="text-muted">{{ facts }}</p>
          <p class="mt-2 text-muted">{{ t('viewer.cannot') }}</p>
        </template>
      </div>
    </div>
    <ConfirmDialog v-if="discarding && edit !== undefined" open :title="t('files.discardTitle')" :text="fill('files.discardAsk', { name: plainName(file.path) })" :action="t('files.discard')" danger @confirm="discard" @cancel="discarding = false" />
  </div>
</template>
