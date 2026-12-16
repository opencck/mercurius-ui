// The changes of one file: the path and the counts, then the lines — taken out on red, put in on green, what stayed
// as it is — each with its number and sign, the text in the colours of the language of the file. A long one shows its
// beginning. Where the lines come from does not matter here: a ```diff block of an answer, or a step of the agent.
// spec: brief/client-app.md#код-и-diff (main repository)
// ref: references/hermes-agent/apps/desktop/src/components/chat/syntax-diff.tsx@e96221fa:L15-L27 — подсветка языком файла под подложкой строки
import { computed, defineComponent, h, inject, ref } from 'vue';
import type { PropType } from 'vue';
import { LINES_SHOWN, moreButton, pieces, shownOf } from './CodeBlock.js';
import CopyCode from './CopyCode.js';
import type { DiffFile } from './diff.js';
import { languageOfFile } from './languages.js';
import { useTokens } from './use-tokens.js';
import { OPEN_WHOLE } from './whole.js';

const SIGN = { add: '+', remove: '-', context: ' ', gap: ' ' } as const;

export default defineComponent({
  name: 'DiffBlock',
  props: {
    file: { type: Object as PropType<DiffFile>, required: true },
    waiting: { type: Boolean, default: false },
    limit: { type: Number, default: LINES_SHOWN },
    /** the path and the counts are told elsewhere */
    headless: { type: Boolean, default: false },
  },
  setup(props) {
    const root = ref<HTMLElement | null>(null);
    const opened = ref(false);
    const whole = inject(OPEN_WHOLE, null);
    const lines = computed(() => props.file.lines);
    const tokens = useTokens(root, () => ({
      code: lines.value.map(l => l.text).join('\n'), language: props.file.path === null ? '' : languageOfFile(props.file.path), waiting: props.waiting,
    }));
    const width = computed(() => String(Math.max(1, ...lines.value.map(l => String(l.newNo ?? l.oldNo ?? '').length))) + 'ch');
    return () => {
      const shown = shownOf(lines.value.length, opened.value, props.limit);
      return h('div', { ref: root, class: 'm-md-code-box m-code m-diff', 'data-diff': props.file.path ?? '' }, [
        props.headless ? null : h('p', { class: 'm-diff-head' }, [
          props.file.path === null ? null : h('span', { class: 'm-strong' }, props.file.path + ' '),
          h('span', { class: 'm-ok' }, '+' + String(props.file.added)), ' ', h('span', { class: 'm-failed' }, '−' + String(props.file.removed)),
        ]),
        h('pre', { class: 'm-md-code', style: { '--m-no': width.value } }, [
          h('code', lines.value.slice(0, shown).map((l, i) => h('span', {
            key: i, class: ['m-code-line', 'm-diff-' + l.kind], 'data-no': (l.kind === 'remove' ? l.oldNo : l.newNo) ?? '', 'data-sign': SIGN[l.kind],
          }, [...pieces(l.kind === 'gap' ? undefined : tokens.value?.[i], l.text), i < shown - 1 ? '\n' : '']))),
        ]),
        moreButton(lines.value.length, shown, opened, props.limit, whole === null ? null : { ...whole, open: () => whole.open({ kind: 'diff', file: props.file }) }),
        h('div', { class: 'm-code-tools' }, [h(CopyCode, { text: lines.value.filter(l => l.kind !== 'gap').map(l => SIGN[l.kind] + l.text).join('\n') })]),
      ]);
    };
  },
});
