<script setup lang="ts">
import { Editor, linesOf, type Block, type Fold, type Piece, type Selection } from '@opencck/mercurius-editor';
import '@opencck/mercurius-editor/style.css';
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { t } from '../i18n.js';
import { languageOfFile } from '../render/languages.js';
import { colourFile, type Token } from '../render/shiki.js';
import './files.css';
import './words.js';

// A text of any length with the colours of its language: the editor draws the lines, Shiki colours them as they are
// done, the text is there at once.
// spec: brief/client-app.md#вкладка-файла-и-редактор (main repository)
const props = withDefaults(defineProps<{
  text: string;
  /** the language is told by the name */
  path: string;
  marks?: ReadonlyMap<number, 'added' | 'modified' | 'deleted'>;
  tints?: ReadonlyMap<number, 'added' | 'removed' | 'changed'>;
  blocks?: readonly Block[];
  folds?: readonly Fold[];
  numberOf?: ((line: number) => number | string) | null;
  wrap?: boolean;
}>(), { marks: () => new Map(), tints: () => new Map(), blocks: () => [], folds: () => [], numberOf: null, wrap: false });
const emit = defineEmits<{ select: [Selection]; mark: [number]; unfold: [Fold]; scroll: [{ top: number; left: number }] }>();

const lines = computed(() => linesOf(props.text));
/** the coloured lines from the first one on; a new array for each part, so the lines in sight are drawn again */
const colours = shallowRef<{ lines: readonly Token[][] }>({ lines: [] });
let stop: (() => void) | undefined;
watch([lines, () => languageOfFile(props.path)], ([all, language]) => {
  stop?.();
  colours.value = { lines: [] };
  stop = colourFile(all, language, (done) => {
    colours.value = { lines: done };
  });
}, { immediate: true });
onBeforeUnmount(() => stop?.());

const piecesOf = computed(() => {
  const { lines: done } = colours.value;
  return (line: number): readonly Piece[] | undefined => done[line]?.map(p => (p.role === undefined ? { text: p.text } : { text: p.text, cls: 'm-s-' + p.role }));
});
const words = computed(() => ({
  find: t('text.find'), none: t('text.none'), next: t('text.next'), previous: t('text.previous'), matchCase: t('text.matchCase'), close: t('text.close'), cut: t('text.cut'), fold: t('text.fold'),
}));

/** what the editor lets do; said here, for the types of a component of another package are not seen by the linter */
type EditorHandle = { goTo(line: number, ch?: number): Promise<void>; openFind(): void; focus(): void; selectedText(): string; scrollTo(at: { top?: number; left?: number }): void };
const editor = ref<EditorHandle | null>(null);
defineExpose({
  goTo: (line: number, ch?: number) => editor.value?.goTo(line, ch), openFind: () => editor.value?.openFind(), focus: () => editor.value?.focus(),
  selectedText: () => editor.value?.selectedText() ?? '', scrollTo: (at: { top?: number; left?: number }) => editor.value?.scrollTo(at),
});
</script>

<template>
  <Editor
    ref="editor" class="m-code-view" :lines="lines" :pieces-of="piecesOf" :marks="marks" :tints="tints" :blocks="blocks" :folds="folds" :number-of="numberOf" :wrap="wrap" :label="path" :words="words"
    @select="emit('select', $event)" @mark="emit('mark', $event)" @unfold="emit('unfold', $event)" @scroll="emit('scroll', $event)"
  />
</template>
