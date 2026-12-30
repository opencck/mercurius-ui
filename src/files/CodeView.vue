<script setup lang="ts">
import { Editor, linesOf, type Block, type Fold, type Piece, type Selection } from '@opencck/mercurius-editor';
import '@opencck/mercurius-editor/style.css';
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { useMenu, type MenuItem } from '../app/context-menu.js';
import { copyText } from '../app/copy.js';
import { useCarrierEdit } from '../carrier.js';
import { t } from '../i18n.js';
import { languageOfFile } from '../render/languages.js';
import { colourFile, type Token } from '../render/shiki.js';
import { carriedColours } from './carried.js';
import '../chat/words.js';
import './files.css';
import './words.js';

// A text of any length with the colours of its language: the editor draws the lines, Shiki colours them as they are
// done, the text is there at once.
// spec: brief/client-app.md#вкладка-файла-и-редактор (main repository)
const props = withDefaults(defineProps<{
  text?: string;
  /** the lines themselves, instead of the text */
  lines?: readonly string[] | undefined;
  /** what is typed comes with `change`; it is given back in `lines` */
  editable?: boolean;
  /** the language is told by the name */
  path: string;
  marks?: ReadonlyMap<number, 'added' | 'modified' | 'deleted'>;
  /** a word beside a line, as who wrote it; null — there is no such column */
  asides?: ReadonlyMap<number, { text: string; title?: string; press?: boolean }> | null;
  tints?: ReadonlyMap<number, 'added' | 'removed' | 'changed'>;
  blocks?: readonly Block[];
  folds?: readonly Fold[];
  numberOf?: ((line: number) => number | string) | null;
  wrap?: boolean;
}>(), { text: '', lines: undefined, editable: false, marks: () => new Map(), asides: null, tints: () => new Map(), blocks: () => [], folds: () => [], numberOf: null, wrap: false });
const emit = defineEmits<{ select: [Selection]; mark: [number]; aside: [number]; unfold: [Fold]; scroll: [{ top: number; left: number }]; change: [readonly string[]]; /** the browser did not give what is in the clipboard */ refused: [] }>();

const lines = computed(() => props.lines ?? linesOf(props.text));
/** the whole is coloured again when the typing pauses, ms */
const PAUSE = 300;
/** the coloured lines from the first one on; a new array for each part, so the lines in sight are drawn again */
const colours = shallowRef<{ lines: readonly Token[][] }>({ lines: [] });
let stop: (() => void) | undefined;
watch([lines, () => props.path, () => props.editable] as const, ([all, path], [was, before]) => {
  stop?.();
  const language = languageOfFile(path);
  // the same file with another text: what did not change keeps its colours until the whole is coloured again
  const carried = was !== undefined && before === path;
  const old = carried ? carriedColours(was, all, colours.value.lines) : [];
  colours.value = { lines: old };
  const paint = (): () => void => colourFile(all, language, (done) => {
    colours.value = { lines: done.length < old.length ? [...done, ...old.slice(done.length)] : done };
  });
  if (carried && props.editable) {
    const timer = setTimeout(() => (stop = paint()), PAUSE);
    stop = () => clearTimeout(timer);
  } else {
    stop = paint();
  }
}, { immediate: true });
onBeforeUnmount(() => stop?.());

const piecesOf = computed(() => {
  const { lines: done } = colours.value;
  return (line: number): readonly Piece[] | undefined => done[line]?.map(p => (p.role === undefined ? { text: p.text } : { text: p.text, cls: 'm-s-' + p.role }));
});
const words = computed(() => ({
  find: t('text.find'), none: t('text.none'), next: t('text.next'), previous: t('text.previous'), matchCase: t('text.matchCase'), close: t('text.close'), cut: t('text.cut'), fold: t('text.fold'),
  replace: t('text.replace'), replaceOne: t('text.replaceOne'), replaceAll: t('text.replaceAll'),
}));

/** what the editor lets do; said here, for the types of a component of another package are not seen by the linter */
type EditorHandle = { goTo(line: number, ch?: number): Promise<void>; openFind(): void; focus(): void; selectedText(): string; selectAll(): void; insert(text: string): void; scrollTo(at: { top?: number; left?: number }): void };
const editor = ref<EditorHandle | null>(null);

// The menu of the right button. The selection is the editor's own, so the browser has nothing to copy here, and there is
// no field under the pointer for it to paste into. The clipboard is read only for the press on "paste": on the desktop
// the main process pastes into the field of the editor, in a browser the page asks, and the browser may ask the person.
// spec: brief/client-app.md#вкладка-файла-и-редактор (main repository) — меню правой кнопки
// ref: references/hermes-agent/apps/desktop/src/app/context-menu/app-context-menu.tsx@e96221fa:L742-L762 — поле в вебе у hermes остаётся меню браузера; отступление: у редактора своё выделение, браузеру показать нечего
const carrier = useCarrierEdit();
/** a finger selects by the browser, and its long press must stay the browser's */
const finger = ref(false);

async function take(cut: boolean): Promise<void> {
  const text = editor.value?.selectedText() ?? '';
  const done = await copyText(text);
  // what could not be copied is not deleted, nor what was selected meanwhile
  if (cut && done && editor.value?.selectedText() === text) {
    editor.value.insert('');
  }
  editor.value?.focus();
}

async function paste(): Promise<void> {
  editor.value?.focus();
  if (carrier !== null) {
    carrier.edit('paste');
    return;
  }
  try {
    editor.value?.insert(await navigator.clipboard.readText());
  } catch {
    emit('refused');
  }
}

const root = computed(() => (editor.value as unknown as { $el?: Element } | null)?.$el ?? null);
useMenu(root, (target) => {
  if (finger.value) {
    return [];
  }
  const none = editor.value?.selectedText() === '';
  // a text the browser has selected (what is put in between the lines) is offered for copying by the menu itself
  const copy: MenuItem[] = target.selection !== '' ? [] : [{ label: t('menu.copy'), icon: 'i-lucide-copy', disabled: none, run: () => void take(false) }];
  return [
    [
      ...(props.editable ? [{ label: t('menu.cut'), icon: 'i-lucide-scissors', disabled: none, run: () => void take(true) }] : []),
      ...copy,
      ...(props.editable ? [{ label: t('menu.paste'), icon: 'i-lucide-clipboard', run: () => void paste() }] : []),
      { label: t('menu.selectAll'), icon: 'i-lucide-text-select', run: () => { editor.value?.selectAll(); editor.value?.focus(); } },
    ],
    [{ label: t('text.find'), icon: 'i-lucide-search', run: () => editor.value?.openFind() }],
  ];
});

defineExpose({
  goTo: (line: number, ch?: number) => editor.value?.goTo(line, ch), openFind: () => editor.value?.openFind(), focus: () => editor.value?.focus(),
  selectedText: () => editor.value?.selectedText() ?? '', selectAll: () => editor.value?.selectAll(), scrollTo: (at: { top?: number; left?: number }) => editor.value?.scrollTo(at),
});
</script>

<template>
  <Editor
    ref="editor" class="m-code-view" :lines="lines" :pieces-of="piecesOf" :marks="marks" :asides="asides" :tints="tints" :blocks="blocks" :folds="folds" :number-of="numberOf" :wrap="wrap" :editable="editable" :label="path" :words="words"
    @pointerdown.capture="finger = $event.pointerType === 'touch'"
    @select="emit('select', $event)" @mark="emit('mark', $event)" @aside="emit('aside', $event)" @unfold="emit('unfold', $event)" @scroll="emit('scroll', $event)" @change="emit('change', $event)"
  />
</template>
