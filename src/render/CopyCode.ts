// The button that copies a block of code and says it did.
import UIcon from '@nuxt/ui/components/Icon.vue';
import { defineComponent, h, onBeforeUnmount, ref } from 'vue';
import { copyText } from '../app/copy.js';
import { t } from '../i18n.js';

const SHOWN_MS = 1500;

/** A copy that is told for a moment; `copied` — it was just done. */
export function useCopied() {
  const copied = ref(false);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const stop = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
    }
  };
  onBeforeUnmount(stop);
  const copy = async (text: string): Promise<void> => {
    if (await copyText(text)) {
      copied.value = true;
      stop();
      timer = setTimeout(() => { copied.value = false; }, SHOWN_MS);
    }
  };
  return { copied, copy };
}

export default defineComponent({
  name: 'CopyCode',
  props: { text: { type: String, required: true } },
  setup(props) {
    const { copied, copy } = useCopied();
    return () => h('button', {
      type: 'button', class: ['m-md-code-copy', copied.value ? 'm-md-code-copied' : ''], title: t(copied.value ? 'copied' : 'copy'),
      'aria-label': t(copied.value ? 'copied' : 'copy'), 'data-code-copy': '', onClick: () => void copy(props.text),
    }, [h(UIcon, { name: copied.value ? 'i-lucide-check' : 'i-lucide-copy' })]);
  },
});
