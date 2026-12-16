// A block of code of an answer: its lines with their numbers, the colours of its language when they are ready, the name
// of the language and a button that copies the code — a command the agent gives is taken in one press. A long block
// shows its beginning and says how many lines are left. The colours come later than the text and change nothing else:
// the block has the same lines before and after, so a feed does not jump. The text is copied without its last line
// break, so a pasted command does not run by itself.
// spec: brief/client-app.md#код-и-diff (main repository)
import { computed, defineComponent, h, inject, ref } from 'vue';
import type { VNodeChild } from 'vue';
import { t } from '../i18n.js';
import CopyCode from './CopyCode.js';
import { languageOf } from './languages.js';
import type { Token } from './shiki.js';
import { useTokens } from './use-tokens.js';
import { OPEN_WHOLE } from './whole.js';

/** lines of a block shown before "… +N lines" */
export const LINES_SHOWN = 30;
/** a block this little over the bound is shown whole: the line that tells of the rest would take as much */
const SLACK = 3;

/** The pieces of a line; a piece names its role, the theme colours it, the text is text. */
export const pieces = (tokens: Token[] | undefined, text: string): VNodeChild[] =>
  (tokens === undefined ? [text] : tokens.map(p => (p.role === undefined ? p.text : h('span', { class: 'm-s-' + p.role }, p.text))));

export const shownOf = (count: number, opened: boolean, limit = LINES_SHOWN): number => (opened || count <= limit + SLACK ? count : limit);

export function moreButton(count: number, shown: number, opened: { value: boolean }, limit = LINES_SHOWN, whole: { word: string; all: boolean; open: () => void } | null = null): VNodeChild {
  if (count > limit + SLACK && whole !== null) {
    return h('button', { type: 'button', class: 'm-code-more', 'data-code-whole': '', onClick: (e: MouseEvent) => {
      // a press of the button is not one of the feed, which takes the keyboard to the input
      e.stopPropagation();
      whole.open();
    } }, t(whole.word).replace('{n}', String(whole.all ? count : count - shown)));
  }
  return count <= limit + SLACK ? null : h('button', {
    type: 'button', class: 'm-code-more', 'data-code-more': '', onClick: () => { opened.value = !opened.value; },
  }, opened.value ? t('code.less') : t('code.more').replace('{n}', String(count - shown)));
}

export default defineComponent({
  name: 'CodeBlock',
  props: {
    text: { type: String, required: true },
    /** the word after ``` */
    lang: { type: String, default: '' },
    /** the block is still being written: it is coloured once, when it is whole */
    waiting: { type: Boolean, default: false },
    /** lines shown before "… +N lines" */
    limit: { type: Number, default: LINES_SHOWN },
  },
  setup(props) {
    const root = ref<HTMLElement | null>(null);
    const opened = ref(false);
    const whole = inject(OPEN_WHOLE, null);
    const code = computed(() => props.text.replace(/\r?\n$/, ''));
    const language = computed(() => languageOf(props.lang));
    const lines = computed(() => code.value.split('\n'));
    const tokens = useTokens(root, () => ({ code: code.value, language: language.value, waiting: props.waiting }));
    return () => {
      const shown = shownOf(lines.value.length, opened.value, props.limit);
      // a single line is a command more often than a file: no number
      const numbered = lines.value.length > 1;
      return h('div', { ref: root, class: 'm-md-code-box m-code', 'data-code-lang': language.value === '' ? undefined : language.value }, [
        h('pre', { class: 'm-md-code', style: { '--m-no': numbered ? String(String(lines.value.length).length + 1) + 'ch' : '0ch' } }, [
          h('code', lines.value.slice(0, shown).map((line, i) => h('span', { key: i, class: 'm-code-line', 'data-no': numbered ? i + 1 : undefined },
            [...pieces(tokens.value?.[i], line), i < shown - 1 ? '\n' : '']))),
        ]),
        moreButton(lines.value.length, shown, opened, props.limit, whole === null ? null : { ...whole, open: () => whole.open({ kind: 'code', text: code.value, lang: props.lang }) }),
        h('div', { class: 'm-code-tools' }, [
          language.value === '' ? null : h('span', { 'data-code-name': '' }, language.value),
          h(CopyCode, { text: code.value }),
        ]),
      ]);
    };
  },
});
