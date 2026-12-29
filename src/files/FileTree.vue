<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import { drawnOf } from '@opencck/mercurius-editor';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
import { observeLayoutRect } from '../app/feed.js';
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import FileIcon from './FileIcon.vue';
import type { FileState, RowLook } from './git.js';
import { plainName } from './names.js';
import { rowsOfTree, type Folder, type TreeRow } from './tree.js';
import './files.css';
import './words.js';

// The tree of a source: only the rows in sight are in the page, so tens of thousands of files scroll as ten do. The
// folders and what is open are the owner's; the tree tells what is asked. A name is text, a hidden character in it is
// shown as a mark: a name must not read as another one.
// spec: brief/client-app.md#панель-файлов (main repository)
const props = defineProps<{
  folders: ReadonlyMap<string, Folder>;
  open: ReadonlySet<string>;
  selected: string | null;
  label: string;
  /** what git says of a row; nothing — it says nothing */
  look?: ((row: TreeRow) => RowLook | undefined) | undefined;
}>();
const emit = defineEmits<{
  toggle: [path: string, open: boolean];
  select: [path: string];
  /** a file asked for; `stay` — by Enter: the keyboard goes to the file */
  open: [path: string, stay: boolean];
  retry: [path: string];
  menu: [path: string, e: MouseEvent];
  /** F2 and Delete on the chosen row */
  rename: [path: string];
  drop: [path: string];
}>();
defineSlots<{ end?: (p: { row: TreeRow }) => unknown }>();

const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
/** px */
const ROW = COARSE ? 34 : 24;
const INDENT = 14;
const OVERSCAN = 10;

/** several trees stand on a screen: the rows of each have ids of their own */
const id = useId();
const box = ref<HTMLElement | null>(null);
const top = ref(0);
const height = ref(0);
const rows = computed(() => rowsOfTree(props.folders, props.open));
const from = computed(() => Math.max(0, Math.min(rows.value.length, Math.floor(top.value / ROW)) - OVERSCAN));
const shown = computed(() => rows.value.slice(from.value, Math.ceil((top.value + height.value) / ROW) + OVERSCAN).map((row, i) => ({ row, at: from.value + i, look: props.look?.(row) })));
const at = computed(() => (props.selected === null ? -1 : rows.value.findIndex(r => 'name' in r && r.path === props.selected)));

let stop: (() => void) | undefined;
onMounted(() => {
  stop = observeLayoutRect(box.value, r => (height.value = r.height));
});
onBeforeUnmount(() => stop?.());

function reveal(i: number): void {
  const el = box.value;
  if (el === null || i < 0) {
    return;
  }
  if (i * ROW < el.scrollTop) {
    el.scrollTop = i * ROW;
  } else if ((i + 1) * ROW > el.scrollTop + el.clientHeight) {
    el.scrollTop = (i + 1) * ROW - el.clientHeight;
  }
}
// chosen from outside (a file opened elsewhere): it comes into sight
watch(() => props.selected, () => void nextTick(() => reveal(at.value)));

const real = (r: TreeRow | undefined): r is TreeRow & { name: string } => r !== undefined && 'name' in r;

function press(row: TreeRow): void {
  if (!real(row)) {
    if (row.kind === 'failed') {
      emit('retry', row.path);
    }
    return;
  }
  emit('select', row.path);
  if (row.kind === 'folder') {
    emit('toggle', row.path, !row.open);
  } else {
    emit('open', row.path, false);
  }
}

/** The nearest row with a name from `i` on, in the direction. */
function go(i: number, dir: 1 | -1): void {
  while (i >= 0 && i < rows.value.length && !real(rows.value[i])) {
    i += dir;
  }
  const row = rows.value[i];
  if (row !== undefined) {
    emit('select', row.path);
  }
}

let typed = '';
let typedAt = 0;
/** Letters typed one after another go to the next name that starts with them. */
function type(e: KeyboardEvent): void {
  const fresh = e.timeStamp - typedAt > 700;
  typed = (fresh ? '' : typed) + e.key.toLowerCase();
  typedAt = e.timeStamp;
  const n = rows.value.length;
  for (let i = 0; i < n; i++) {
    const k = (Math.max(0, at.value) + (fresh ? 1 : 0) + i) % n;
    const row = rows.value[k];
    if (real(row) && row.name.toLowerCase().startsWith(typed)) {
      emit('select', row.path);
      return;
    }
  }
}

function onKey(e: KeyboardEvent): void {
  const row = rows.value[at.value];
  const page = Math.max(1, Math.floor(height.value / ROW) - 1);
  const last = rows.value.length - 1;
  switch (e.key) {
    case 'ArrowDown': go(at.value + 1, 1); break;
    case 'ArrowUp': go(at.value === -1 ? last : at.value - 1, -1); break;
    case 'PageDown': go(Math.min(last, at.value + page), -1); break;
    case 'PageUp': go(Math.max(0, at.value - page), 1); break;
    case 'Home': go(0, 1); break;
    case 'End': go(last, -1); break;
    case 'ArrowRight':
      if (row?.kind === 'folder') {
        if (row.open) {
          go(at.value + 1, 1);
        } else {
          emit('toggle', row.path, true);
        }
      }
      break;
    case 'ArrowLeft':
      if (row?.kind === 'folder' && row.open) {
        emit('toggle', row.path, false);
      } else if (row !== undefined) {
        // the row above that this one stands under; a repository in the tree of changes has a path for its name
        const up = rows.value.slice(0, at.value).findLast(r => r.depth < row.depth);
        if (up !== undefined) {
          emit('select', up.path);
        }
      }
      break;
    case 'Enter':
      if (row?.kind === 'folder') {
        emit('toggle', row.path, !row.open);
      } else if (real(row)) {
        emit('open', row.path, true);
      }
      break;
    case 'F2':
    case 'Delete':
      if (!real(row)) {
        return;
      }
      if (e.key === 'F2') {
        emit('rename', row.path);
      } else {
        emit('drop', row.path);
      }
      break;
    default:
      if (e.key.length !== 1 || e.key === ' ' || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      type(e);
  }
  e.preventDefault();
  e.stopPropagation();
}

function onMenu(row: TreeRow, e: MouseEvent): void {
  if (real(row)) {
    emit('select', row.path);
    emit('menu', row.path, e);
  }
}

/** The state of a file in words: the letter and the colour alone say it to nobody who does not know them. */
function told(f: FileState): string {
  const from = f.item.from === null ? '' : ' · ' + fill('git.from', { name: plainName(f.item.from) });
  return t('git.state.' + f.state) + from + (f.staged === null ? '' : ' · ' + t(f.staged === 'all' ? 'git.staged' : 'git.stagedPart'));
}
const NOTES = { reading: 'files.reading', empty: 'files.empty', failed: 'files.failed' } as const;
defineExpose({ focus: () => box.value?.focus({ preventScroll: true }) });
</script>

<template>
  <div
    ref="box" class="m-tree" role="tree" tabindex="0" :aria-label="label" :aria-activedescendant="at >= 0 ? `${id}-${at}` : undefined" data-file-tree
    @scroll.passive="top = box!.scrollTop" @keydown="onKey"
  >
    <div class="m-tree-sheet" :style="{ height: rows.length * ROW + 'px' }">
      <div
        v-for="s in shown" :id="`${id}-${s.at}`" :key="s.row.key" class="m-tree-row" role="treeitem" :aria-level="s.row.depth + 1" :aria-selected="s.at === at"
        :aria-expanded="s.row.kind === 'folder' ? s.row.open : undefined" :style="{ top: s.at * ROW + 'px', height: ROW + 'px', paddingInlineStart: 6 + s.row.depth * INDENT + 'px' }"
        :data-tree-row="'name' in s.row ? s.row.path : undefined" :data-tree-note="'name' in s.row ? undefined : s.row.kind" :title="'name' in s.row && s.row.entry.secret ? t('files.secret') : undefined"
        @click="press(s.row)" @contextmenu="onMenu(s.row, $event)"
      >
        <template v-if="'name' in s.row">
          <UIcon v-if="s.row.kind === 'folder'" name="i-lucide-chevron-right" class="m-tree-chevron" :class="{ 'm-tree-chevron-open': s.row.open }" />
          <span v-else class="m-tree-chevron" />
          <FileIcon :path="s.row.path" :kind="s.row.kind" :open="s.row.kind === 'folder' && s.row.open" :class="{ 'm-tree-ignored': s.row.entry.ignored || s.look?.ignored }" />
          <span class="m-tree-name" :class="[s.look?.tone === undefined ? '' : 'm-git-' + s.look.tone, { 'm-tree-ignored': s.row.entry.ignored || s.look?.ignored, 'm-tree-gone': s.row.entry.gone }]"><span v-for="(p, i) in drawnOf(s.row.name, undefined)" :key="i" :class="{ 'm-tree-special': p.special !== undefined }" :title="p.special">{{ p.text }}</span></span>
          <UIcon v-if="s.row.kind === 'link'" name="i-lucide-corner-down-right" class="m-tree-chevron" :aria-label="t('files.link')" />
          <UIcon v-if="s.row.entry.secret" name="i-lucide-lock" class="m-tree-chevron" :aria-label="t('files.secret')" />
          <slot name="end" :row="s.row" />
          <span v-if="s.look?.file !== undefined" class="m-git-letter" :class="'m-git-' + s.look.file.tone" role="img" :title="told(s.look.file)" :aria-label="told(s.look.file)" :data-git-state="s.look.file.state">
            <span v-if="s.look.file.staged !== null" class="m-git-dot" :class="{ 'm-git-dot-part': s.look.file.staged === 'part' }" :data-git-staged="s.look.file.staged" />{{ s.look.file.letter }}
          </span>
          <span v-else-if="s.row.kind === 'folder' && s.look?.tone !== undefined" class="m-git-letter" :class="'m-git-' + s.look.tone" role="img" :title="t('git.inside')" :aria-label="t('git.inside')">•</span>
        </template>
        <span v-else class="m-tree-note ps-5">{{ s.row.kind === 'more' ? fill('files.more', { n: s.row.count }) : t(NOTES[s.row.kind]) }}</span>
      </div>
    </div>
  </div>
</template>
