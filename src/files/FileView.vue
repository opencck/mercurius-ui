<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { copyText } from '../app/copy.js';
import { isAudio, isAudioType, isImage, isImageType, isVideoType, MAX_TEXT, textOf, type Images } from '../app/images.js';
import { factsOf } from '../app/parts.js';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import { chatOfSource, type FilePane } from '../panes/panes.js';
import { contextOfSource, type FileRef, type SourceFile } from '../protocol/index.js';
import CodeView from './CodeView.vue';
import FileIcon from './FileIcon.vue';
import { plainName } from './names.js';
import '../chat/words.js';
import '../console/words.js';
import '../viewer/words.js';
import './files.css';
import './words.js';

// A file of a source on its tab: a text with the colours of its language, a picture, a sound, a video; anything else is
// a card with what is known of it. A place of secrets is shown only after a question, and the answer lives as long as
// the tab shows this file. Nothing of the file is run, and its bytes are kept nowhere else.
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

type Shown = { kind: 'reading' | 'ask' | 'card' } | { kind: 'failed'; error: string } | { kind: 'text'; text: string } | { kind: 'image' | 'audio' | 'video'; url: string };
const shown = shallowRef<Shown>({ kind: 'reading' });
const known = shallowRef<SourceFile | null>(null);
const agreed = ref(false);
const full = ref(false);
const copied = ref(false);
/** why the file on screen could not be read again; '' — it could */
const stale = ref('');
const code = ref<{ focus(): void } | null>(null);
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
    const text = blob === null ? null : textOf(new Uint8Array(await blob.arrayBuffer()));
    return text === null ? { kind: 'card' } : { kind: 'text', text };
  }
  if (!isImage(file.path, null) && !isAudio({ name: file.path, mime: null }) && !/\.(mp4|webm|m4v)$/i.test(file.path)) {
    return { kind: 'card' };
  }
  const blob = await images.blobAt(file.url);
  const kind = blob === null ? null : isImageType(blob.type) ? 'image' : isVideoType(blob.type) ? 'video' : isAudioType(blob.type) ? 'audio' : null;
  return blob === null || kind === null ? { kind: 'card' } : { kind, url: URL.createObjectURL(blob) };
}

/** `again` — the file on screen is read anew: it stays until something else is there */
async function read(again = false): Promise<void> {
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
  if (again && before !== null && before.size === got.size && before.modified === got.modified && before.consent === got.consent) {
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

watch(() => props.file.source + '\n' + props.file.path, () => {
  agreed.value = false;
  full.value = false;
  void read();
}, { immediate: true });
// spec: brief/client-app.md#события-панелей (main repository) — the server tells when files of the context changed
watch(() => [props.session.agent.value.panels['files:' + (contextOfSource(props.file.source) ?? '')], props.session.agent.value.connection === 'online'] as const, ([, online]) => {
  if (online) {
    readAgain();
  }
});
watch([() => props.focus === true, code], ([focus, editor]) => {
  if (focus && editor !== null) {
    editor.focus();
  }
}, { flush: 'post' });
onBeforeUnmount(() => {
  turn++;
  clearTimeout(timer ?? undefined);
  show({ kind: 'reading' });
});

function agree(): void {
  agreed.value = true;
  void read();
}
async function copyPath(): Promise<void> {
  copied.value = await copyText(props.file.path);
  setTimeout(() => (copied.value = false), 1500);
}
const saved = computed<FileRef>(() => ({ name: plainName(props.file.path), size: known.value?.size ?? 0, mime: null, file: props.file.path }));
const facts = computed(() => (known.value === null ? '' : factsOf(saved.value, t('console.units')).filter(Boolean).join(' · ')));
const saves = computed(() => props.download != null && known.value !== null && (!known.value.secret || agreed.value));
const folders = computed(() => props.file.path.split('/').slice(0, -1).map(p => plainName(p)));
</script>

<template>
  <div class="flex h-full min-h-0 flex-col" :data-file-view="file.path" :data-file-shown="shown.kind">
    <div class="flex shrink-0 items-center gap-1.5 border-b border-default px-2 py-0.5 text-xs text-muted" data-file-head>
      <FileIcon :path="file.path" />
      <button type="button" class="min-w-0 flex-1 truncate text-start hover:text-default" :title="t(copied ? 'files.copied' : 'files.copyPath')" data-file-path @click="copyPath">
        <span v-for="(f, i) in folders" :key="i">{{ f }}<span class="text-dimmed">/</span></span><span class="text-default">{{ plainName(file.path) }}</span>
      </button>
      <span v-if="copied" class="shrink-0" role="status">{{ t('files.copied') }}</span>
      <span class="hidden shrink-0 sm:inline">{{ facts }}</span>
      <UButton v-if="saves" size="xs" color="neutral" variant="ghost" icon="i-lucide-download" :aria-label="t('download')" :title="t('download')" data-file-download @click="download!(chatOfSource(file.source, agreed), saved)" />
    </div>
    <p v-if="stale !== ''" class="shrink-0 px-2 py-0.5 text-xs text-warning" role="alert" data-file-stale>{{ stale }}</p>
    <div class="flex min-h-0 flex-1 flex-col">
      <CodeView v-if="shown.kind === 'text'" ref="code" class="min-h-0 flex-1" :text="shown.text" :path="file.path" />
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
        <template v-if="shown.kind === 'ask'">
          <p class="my-3 text-muted">{{ t('files.askSecret') }}</p>
          <UButton size="sm" color="warning" variant="soft" icon="i-lucide-lock-open" data-file-agree @click="agree">{{ t('files.showSecret') }}</UButton>
        </template>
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
  </div>
</template>
