<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { useMenu, type MenuItem, type MenuSections } from '../app/context-menu.js';
import { copyText } from '../app/copy.js';
import type { Session } from '../app/session.js';
import { activeInput } from '../app/type-focus.js';
import { t } from '../i18n.js';
import SearchField from '../kit/SearchField.vue';
import { chatOfSource, filePaneOf, nameOfPath, paneOfFile } from '../panes/panes.js';
import type { FileRef, SourceEntry, SourceFound, SourceRow } from '../protocol/index.js';
import FileIcon from './FileIcon.vue';
import FileTree from './FileTree.vue';
import { createExplorer, type Explorer } from './explorer.js';
import { pathForText, plainName } from './names.js';
import { parentOf } from './tree.js';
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
const emit = defineEmits<{ open: [pane: string, how: 'preview' | 'stay' | 'beside'] }>();

/** the search waits for a pause in typing, ms */
const FIND_AFTER = 250;
const FIND_FROM = 2;

const sources = ref<SourceRow[]>([]);
const source = ref<string | null>(null);
const tree = shallowRef<Explorer | null>(null);
const selected = ref<string | null>(null);
const failed = ref('');
const query = ref('');
const found = shallowRef<SourceFound | { error: string } | null>(null);
const root = ref<HTMLElement | null>(null);
const online = computed(() => props.session.agent.value.connection === 'online');

async function readSources(): Promise<void> {
  const context = props.context;
  const got = await props.session.explorerSources(context);
  if (context !== props.context) {
    return;
  }
  if ('error' in got) {
    failed.value = got.error;
    return;
  }
  failed.value = '';
  sources.value = got;
  if (!got.some(s => s.id === source.value)) {
    source.value = got[0]?.id ?? null;
  }
}
watch(() => props.context, () => {
  sources.value = [];
  source.value = null;
  void readSources();
}, { immediate: true });
watch(source, (id) => {
  tree.value?.dispose();
  selected.value = null;
  query.value = '';
  tree.value = id === null ? null : createExplorer({ source: id, list: (s, paths) => props.session.explorerList(s, paths) });
}, { flush: 'sync' });

function refresh(): void {
  if (source.value === null) {
    void readSources();
  } else {
    tree.value?.refresh();
  }
}
// spec: brief/client-app.md#события-панелей (main repository) — the server tells when files of the context changed
watch(() => props.session.agent.value.panels['files:' + props.context], refresh);
watch(online, (now) => {
  if (now) {
    refresh();
  }
});
onMounted(() => window.addEventListener('focus', refresh));
onUnmounted(() => {
  window.removeEventListener('focus', refresh);
  tree.value?.dispose();
  clearTimeout(timer);
});

const here = computed(() => {
  const f = filePaneOf(props.current);
  return f !== null && f.source === source.value ? f.path : null;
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
  return entry ?? null;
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
    // a place of secrets is saved from its tab, after the question there
    ...(save != null && !entry.secret ? [{ label: t('download'), icon: 'i-lucide-download', run: () => save(chatOfSource(at), { name: plainName(path), size: entry.size ?? 0, mime: null, file: path }) }] : []),
  ];
  return [files, [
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
    return [[{ label: t('files.refresh'), icon: 'i-lucide-refresh-cw', run: refresh }]];
  }
  selected.value = path;
  return menu(path);
});
</script>

<template>
  <div ref="root" class="flex h-full min-h-0 flex-col" :data-files-panel="context">
    <div class="flex shrink-0 items-center gap-1 px-2 py-1">
      <select v-if="sources.length > 1" v-model="source" class="max-w-32 rounded border border-default bg-default px-1 py-1 text-xs" :aria-label="t('files.source')" data-files-source>
        <option v-for="s in sources" :key="s.id" :value="s.id">{{ t('files.sandbox') }}</option>
      </select>
      <SearchField v-model="query" class="flex-1" :placeholder="t('files.find')" name="files-search" />
      <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-refresh-cw" :aria-label="t('files.refresh')" :title="t('files.refresh')" data-files-refresh @click="refresh" />
    </div>
    <p v-if="!online" class="shrink-0 px-3 py-0.5 text-xs text-warning" role="status">{{ t('state.offline') }}</p>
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
    <FileTree
      v-else-if="tree !== null" class="min-h-0 flex-1" :folders="tree.folders.value" :open="tree.open.value" :selected="selected" :label="t('files.title')"
      @toggle="tree.toggle" @select="selected = $event" @retry="tree.retry" @open="(path, stay) => open(path, stay ? 'stay' : 'preview')"
    />
    <p v-else-if="failed === ''" class="px-3 py-1 text-sm text-muted">{{ t('loading') }}</p>
  </div>
</template>
