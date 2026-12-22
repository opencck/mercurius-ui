// The text of a person's message as it was written; a message that is JSON as a whole is a block of code, indented and
// coloured like one in an answer.
// spec: brief/client-app.md#json-в-ленте (main repository)
import { computed, defineComponent, h } from 'vue';
import CodeBlock from '../render/CodeBlock.js';
import { prettyJson } from '../render/json.js';

export default defineComponent({
  name: 'PersonText',
  props: {
    text: { type: String, required: true },
  },
  setup(props) {
    const json = computed(() => prettyJson(props.text));
    return () => (json.value === null
      ? h('p', { class: 'whitespace-pre-wrap break-words text-sm' }, props.text)
      : h(CodeBlock, { text: json.value, lang: 'json' }));
  },
});
