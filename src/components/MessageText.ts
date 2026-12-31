// The text of a message drawn from Markdown as components (no v-html). The message is split into markdown-it's own
// top-level blocks; a finished block keeps the same tree and its own block component, so while an answer streams
// only the last block is built and rendered again. Each draw parses the whole text, so a streaming answer is drawn at
// most once per animation frame, and once it is long, at most every 100 ms; the final text is drawn at once.
// spec: brief/client-app.md#рендер-ответа-и-быстродействие — рендер ответа и быстродействие
import { computed, defineComponent, h, inject, onBeforeUnmount, ref, watch } from 'vue';
import type { PropType } from 'vue';
import { parseBlocks } from '../render/markdown.js';
import MdBlock from '../render/MdBlock.js';
import { RENDER_CONTEXT } from '../render/vnodes.js';
import type { RenderContext } from '../render/vnodes.js';

/** Over this length a streaming answer is drawn at most every LONG_EVERY ms. */
export const LONG_STREAM = 20_000;
const LONG_EVERY = 100;

const nextFrame = (cb: () => void): (() => void) => {
  if (typeof requestAnimationFrame === 'function') {
    const id = requestAnimationFrame(cb);
    return () => cancelAnimationFrame(id);
  }
  const id = setTimeout(cb, 16);
  return () => clearTimeout(id);
};

export default defineComponent({
  name: 'MessageText',
  props: {
    text: { type: String, required: true },
    /** the answer is still coming: its last block may change, so it is not cached */
    streaming: { type: Boolean, default: false },
    /** overrides the handler given by provideRender */
    openLink: { type: Function as PropType<((url: string) => void) | undefined>, default: undefined },
    /** overrides the resolver given by provideRender */
    resolveImage: { type: Function as PropType<((src: string) => string | null) | undefined>, default: undefined },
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
      if (given.ownLink !== undefined) {
        out.ownLink = given.ownLink;
      }
      return out;
    });

    // the text drawn now: while streaming it lags the prop by at most one frame (or LONG_EVERY for a long answer)
    const shown = ref(props.text);
    let cancel: (() => void) | null = null;
    let last = 0;
    const flush = (): void => {
      cancel = null;
      last = Date.now();
      shown.value = props.text;
    };
    const stop = (): void => {
      cancel?.();
      cancel = null;
    };
    watch(() => [props.text, props.streaming] as const, ([text, streaming]) => {
      if (!streaming) {
        stop();
        shown.value = text;
        return;
      }
      if (cancel !== null) {
        // a draw is already due; it takes the latest text
        return;
      }
      const wait = text.length > LONG_STREAM ? LONG_EVERY - (Date.now() - last) : 0;
      if (wait > 0) {
        const id = setTimeout(() => {
          cancel = nextFrame(flush);
        }, wait);
        cancel = () => clearTimeout(id);
      } else {
        cancel = nextFrame(flush);
      }
    });
    onBeforeUnmount(stop);

    // a render caused by anything else (a new text prop not drawn yet, the parent) reuses the parsed blocks
    const blocks = computed(() => parseBlocks(shown.value, props.streaming));

    return () => h('div', { class: 'm-md', 'data-message-text': '' },
      blocks.value.map((b, i) => h(MdBlock, { key: i, nodes: b.nodes, ctx: ctx.value, waiting: !b.finished })));
  },
});
