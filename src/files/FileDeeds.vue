<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UInput from '@nuxt/ui/components/Input.vue';
import UModal from '@nuxt/ui/components/Modal.vue';
import { computed, ref } from 'vue';
import type { Session } from '../app/session.js';
import ConfirmDialog from '../chat/ConfirmDialog.vue';
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import { nameOfPath } from '../panes/panes.js';
import { isSourcePath, type SourceEdited } from '../protocol/index.js';
import { editsOf } from './edits.js';
import { plainName, plainText } from './names.js';
import { joinPath, parentOf } from './tree.js';
import './words.js';

// What a person does to a row of the tree: a new file or folder, another name, another place, deletion. Each asks first
// — for a name or for a consent — and a refusal is told in the same window.
// spec: brief/client-app.md#правка-файлов (main repository)
const props = defineProps<{ session: Session; source: string }>();
const emit = defineEmits<{ made: [path: string, kind: 'file' | 'folder']; moved: [from: string, to: string]; dropped: [path: string] }>();

type Kind = 'file' | 'folder' | 'rename' | 'move';
const TITLES = { file: 'files.newFile', folder: 'files.newFolder', rename: 'files.rename', move: 'files.move' } as const;
/** `at` — the folder something is made in, or what gets another name */
const naming = ref<{ kind: Kind; at: string; text: string; error: string; busy: boolean; consent: boolean } | null>(null);
const dropping = ref<{ path: string; folder: boolean; forever: boolean; error: string; busy: boolean } | null>(null);

function start(kind: Kind, at: string): void {
  naming.value = { kind, at, text: kind === 'rename' ? nameOfPath(at) : kind === 'move' ? at : '', error: '', busy: false, consent: false };
}
function askDrop(path: string, folder: boolean): void {
  dropping.value = { path, folder, forever: false, error: '', busy: false };
}
defineExpose({ start, askDrop, moveTo });

const wordOf = (got: SourceEdited | { error: string }): string => ('error' in got ? got.error : t('files.did.' + got.state));
/** where it goes; null — this is no name */
const target = computed(() => {
  const n = naming.value;
  if (n === null) {
    return null;
  }
  const text = n.text.trim();
  const path = n.kind === 'move' ? text.replace(/^\/+|\/+$/g, '') : text.includes('/') ? '' : joinPath(n.kind === 'rename' ? parentOf(n.at) : n.at, text);
  return text !== '' && isSourcePath(path) ? path : null;
});
const nameError = computed(() => {
  const n = naming.value;
  return n === null ? '' : n.error !== '' ? n.error : n.text.trim() !== '' && target.value === null ? t(n.kind === 'move' ? 'files.pathBad' : 'files.nameBad') : '';
});

async function name(): Promise<void> {
  const n = naming.value;
  const to = target.value;
  if (n === null || to === null || n.busy) {
    return;
  }
  naming.value = { ...n, busy: true, error: '' };
  const got = n.kind === 'file' || n.kind === 'folder' ? await props.session.explorerMake(props.source, to, n.kind, n.consent) : await props.session.explorerMove(props.source, n.at, to, n.consent);
  if (naming.value === null) {
    return;
  }
  if ('error' in got || got.state !== 'done') {
    const asks = !('error' in got) && got.state === 'asks';
    naming.value = { ...naming.value, busy: false, consent: asks, error: asks ? t('files.nameSecret') : wordOf(got) };
    return;
  }
  naming.value = null;
  if (n.kind === 'file' || n.kind === 'folder') {
    emit('made', to, n.kind);
  } else {
    editsOf(props.session).moved(props.source, n.at, to);
    emit('moved', n.at, to);
  }
}

/** Moves a row at once, as it was dragged; what does not work out is told in the window of the move, with the place in it. */
async function moveTo(from: string, to: string): Promise<boolean> {
  const got = await props.session.explorerMove(props.source, from, to, false);
  if ('error' in got || got.state !== 'done') {
    const asks = !('error' in got) && got.state === 'asks';
    naming.value = { kind: 'move', at: from, text: to, error: asks ? t('files.nameSecret') : wordOf(got), busy: false, consent: asks };
    return false;
  }
  editsOf(props.session).moved(props.source, from, to);
  emit('moved', from, to);
  return true;
}

const dropText = computed(() => {
  const d = dropping.value;
  if (d === null) {
    return '';
  }
  const machine = props.source.startsWith('machine:');
  return fill(d.folder ? 'files.dropFolderAsk' : 'files.dropAsk', { name: plainText(d.path) }) + ' ' + t(d.forever ? 'files.dropForever' : machine ? 'files.dropToBin' : 'files.dropKept');
});
async function drop(): Promise<void> {
  const d = dropping.value;
  if (d === null || d.busy) {
    return;
  }
  dropping.value = { ...d, busy: true, error: '' };
  const got = await props.session.explorerDrop(props.source, d.path, d.forever);
  if (dropping.value === null) {
    return;
  }
  if (!('error' in got) && got.state === 'done') {
    dropping.value = null;
    emit('dropped', d.path);
    return;
  }
  // nothing keeps it: the person says once more, with that in view
  const unkept = !('error' in got) && got.state === 'unkept' && !props.source.startsWith('machine:') && !d.forever;
  dropping.value = { ...d, forever: d.forever || unkept, busy: false, error: unkept ? '' : 'error' in got || got.state !== 'unkept' ? wordOf(got) : t('files.binRefused') };
}
function setText(text: string | number | null | undefined): void {
  if (naming.value !== null) {
    naming.value = { ...naming.value, text: String(text ?? ''), consent: false, error: '' };
  }
}
/** the name without its ending is what is changed most often */
function onFocus(e: FocusEvent): void {
  const el = e.target;
  if (el instanceof HTMLInputElement && naming.value !== null && (naming.value.kind === 'rename' || naming.value.kind === 'move')) {
    const from = el.value.lastIndexOf('/') + 1;
    const dot = el.value.lastIndexOf('.');
    el.setSelectionRange(from, dot > from ? dot : el.value.length);
  }
}
</script>

<template>
  <UModal
    v-if="naming !== null" open :title="t(TITLES[naming.kind])" :description="naming.kind === 'rename' || naming.kind === 'move' ? plainName(naming.at) : fill('files.newIn', { folder: naming.at === '' ? '/' : plainText(naming.at) })"
    @update:open="(v: boolean) => { if (!v) naming = null; }"
  >
    <template #body>
      <form class="space-y-2" @submit.prevent="name">
        <UInput :model-value="naming.text" class="w-full" maxlength="1000" autofocus :placeholder="t(naming.kind === 'move' ? 'files.newPath' : 'files.name')" :aria-label="t(naming.kind === 'move' ? 'files.newPath' : 'files.name')" data-file-name @update:model-value="setText" @focus="onFocus" />
        <p v-if="nameError !== ''" class="text-sm text-error" role="alert" data-file-name-error>{{ nameError }}</p>
        <button type="submit" class="hidden" />
      </form>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" @click="naming = null">{{ t('cancel') }}</UButton>
        <UButton :disabled="target === null" :loading="naming.busy" data-file-name-ok @click="name">{{ t(naming.kind === 'rename' ? 'files.rename' : naming.kind === 'move' ? 'files.moveIt' : 'files.make') }}</UButton>
      </div>
    </template>
  </UModal>
  <ConfirmDialog v-if="dropping !== null" open :title="t('files.drop')" :text="dropText" :action="t(dropping.forever ? 'files.dropForeverIt' : 'files.drop')" danger :error="dropping.error" :busy="dropping.busy" @confirm="drop" @cancel="dropping = null" />
</template>
