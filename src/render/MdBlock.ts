// One finished block of an answer: its props stay the same objects while the block is the same, so Vue skips it when
// the message renders again for a new piece of the tail.
import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import type { MdNode } from './markdown.js';
import { renderNodes } from './vnodes.js';
import type { RenderContext } from './vnodes.js';

export default defineComponent({
  name: 'MdBlock',
  props: {
    nodes: { type: Array as PropType<MdNode[]>, required: true },
    ctx: { type: Object as PropType<RenderContext>, required: true },
    waiting: { type: Boolean, default: false },
  },
  setup(props) {
    return () => renderNodes(props.nodes, props.ctx, props.waiting);
  },
});
