// Safe render of an answer: Markdown → tree of allowed nodes → Vue nodes.
import { provide } from 'vue';
import { RENDER_CONTEXT } from './vnodes.js';
import type { RenderContext } from './vnodes.js';

export { MAX_MARKDOWN, parseBlock, parseMarkdown, safeHref, safeImageUrl } from './markdown.js';
export type { MdNode, MdTag } from './markdown.js';
export { MAX_HIGHLIGHT, codeLanguage, highlightCode } from './highlight.js';
export type { HlNode } from './highlight.js';
export { advanceScan, createScan } from './stream.js';
export type { ScanState } from './stream.js';
export { RENDER_CONTEXT, renderNodes } from './vnodes.js';
export type { RenderContext } from './vnodes.js';

/** Gives every MessageText below the application's link handler and image resolver; call it in setup. */
export function provideRender(ctx: RenderContext): void {
  provide(RENDER_CONTEXT, ctx);
}
