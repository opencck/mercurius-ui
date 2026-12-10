// The text of a message drawn from Markdown as components (no v-html). While an answer streams, finished blocks keep
// their parsed trees and their own block components, so a new piece re-parses and re-renders only the open tail; a
// finished message has every block cached by its source.
// spec: brief/client-app.md#вид-чат-и-вид-консоль — рендер ответа и быстродействие
import { computed, defineComponent, h, inject } from 'vue';
import type { PropType } from 'vue';
import { parseBlock, parseMarkdown } from '../render/markdown.js';
import MdBlock from '../render/MdBlock.js';
import { advanceScan, createScan } from '../render/stream.js';
import { RENDER_CONTEXT } from '../render/vnodes.js';
import type { RenderContext } from '../render/vnodes.js';

export default defineComponent({
  name: 'MessageText',
  props: {
    text: { type: String, required: true },
    /** the answer is still coming: the tail is parsed on every change and not cached */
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
    // not reactive on purpose: the scanner only moves forward, and it is read during render
    const scan = createScan();

    return () => {
      advanceScan(props.text, scan);
      const tail = props.text.slice(scan.settled);
      const blocks = scan.blocks.map((b, i) => h(MdBlock, { key: i, nodes: parseBlock(b), ctx: ctx.value }));
      if (tail.trim() !== '') {
        blocks.push(h(MdBlock, { key: 'tail', nodes: props.streaming ? parseMarkdown(tail) : parseBlock(tail), ctx: ctx.value }));
      }
      return h('div', { class: 'm-md', 'data-message-text': '' }, blocks);
    };
  },
});
