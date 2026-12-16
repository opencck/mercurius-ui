// A path of a file named in an answer: a press copies it.
import { defineComponent, h } from 'vue';
import { t } from '../i18n.js';
import { useCopied } from './CopyCode.js';

export default defineComponent({
  name: 'PathCode',
  props: { text: { type: String, required: true } },
  setup(props) {
    const { copied, copy } = useCopied();
    const press = (e: Event): void => {
      // a selection made over the path is the person's, not a press
      if ((window.getSelection()?.toString() ?? '') === '') {
        e.preventDefault();
        void copy(props.text);
      }
    };
    return () => h('code', {
      class: ['m-md-code-inline m-md-path', copied.value ? 'm-md-path-copied' : ''], role: 'button', tabindex: 0, 'data-path': props.text,
      title: t(copied.value ? 'copied' : 'code.copyPath'), onClick: press,
      onKeydown: (e: KeyboardEvent) => {
        if (e.key === 'Enter') {
          press(e);
        }
      },
    }, props.text);
  },
});
