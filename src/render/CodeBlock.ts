// A block of code of an answer with a button that copies it: a command the agent gives (pairing a machine, a line for
// a terminal) is taken in one press. The button shows on hover where there is a pointer and always where there is
// none (theme.css); the text is copied without its last line break, so a pasted command does not run by itself.
// spec: brief/client-app.md#рендер-ответа-и-быстродействие (main repository)
import UIcon from '@nuxt/ui/components/Icon.vue';
import { defineComponent, h, onBeforeUnmount, ref } from 'vue';
import type { PropType, VNodeChild } from 'vue';
import { copyText } from '../app/copy.js';
import { t } from '../i18n.js';
import type { HlNode } from './highlight.js';

const SHOWN_MS = 1500;

function highlighted(nodes: HlNode[]): VNodeChild[] {
  return nodes.map(n => (typeof n === 'string' ? n : h('span', { class: 'hljs-' + (n.scope.split('.')[0] ?? '') }, highlighted(n.children))));
}

export default defineComponent({
  name: 'CodeBlock',
  props: {
    text: { type: String, required: true },
    lang: { type: String, default: '' },
    highlighted: { type: Array as PropType<HlNode[] | null>, default: null },
  },
  setup(props) {
    const copied = ref(false);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const copy = async (): Promise<void> => {
      if (await copyText(props.text.replace(/\r?\n$/, ''))) {
        copied.value = true;
        if (timer !== null) {
          clearTimeout(timer);
        }
        timer = setTimeout(() => { copied.value = false; }, SHOWN_MS);
      }
    };
    onBeforeUnmount(() => {
      if (timer !== null) {
        clearTimeout(timer);
      }
    });
    return () => h('div', { class: 'm-md-code-box' }, [
      h('pre', { class: 'm-md-code', 'data-lang': props.lang === '' ? undefined : props.lang }, [
        h('code', props.highlighted === null ? props.text : highlighted(props.highlighted)),
      ]),
      h('button', {
        type: 'button', class: ['m-md-code-copy', copied.value ? 'm-md-code-copied' : ''], title: t(copied.value ? 'copied' : 'copy'),
        'aria-label': t(copied.value ? 'copied' : 'copy'), 'data-code-copy': '', onClick: () => void copy(),
      }, [h(UIcon, { name: copied.value ? 'i-lucide-check' : 'i-lucide-copy' })]),
    ]);
  },
});
