// The text of a message drawn from Markdown as components (no v-html). The message is split into markdown-it's own
// top-level blocks; a finished block keeps the same tree and its own block component, so while an answer streams
// only the last block is built and rendered again.
// spec: brief/client-app.md#вид-чат-и-вид-консоль — рендер ответа и быстродействие
import { computed, defineComponent, h, inject } from 'vue';
import type { PropType } from 'vue';
import { parseBlocks } from '../render/markdown.js';
import MdBlock from '../render/MdBlock.js';
import { RENDER_CONTEXT } from '../render/vnodes.js';
import type { RenderContext } from '../render/vnodes.js';

export default defineComponent({
  name: 'MessageText',
  props: {
    text: { type: String, required: true },
    /** the answer is still coming: its last block may change, so it is not cached */
    streaming: { type: Boolean, default: false },
    /** overrides the handler given by provideRender */
    openLink: { type: Function as PropType<(url: string) => void>, default: undefined },
    /** overrides the resolver given by provideRender */
    resolveImage: { type: Function as PropType<(src: string) => string | null>, default: undefined },
  },
  setup(props) {
    const given = inject(RENDER_CONTEXT, {});
    const ctx = computed((): RenderContext => {
      const out: RenderContext = {};
      const open = props.openLink ?? given.openLink;
      const resolve = props.resolveImage ?? given.resolveImage;
      if (open !== undefined) {
        out.openLink = open;
      }
      if (resolve !== undefined) {
        out.resolveImage = resolve;
      }
      return out;
    });

    return () => h('div', { class: 'm-md', 'data-message-text': '' },
      parseBlocks(props.text, props.streaming).map((b, i) => h(MdBlock, { key: i, nodes: b.nodes, ctx: ctx.value })));
  },
});
