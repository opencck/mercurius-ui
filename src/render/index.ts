// Safe render of an answer: Markdown → tree of allowed nodes → Vue nodes.
import { provide } from 'vue';
import { RENDER_CONTEXT } from './vnodes.js';
import type { RenderContext } from './vnodes.js';

export { MAX_MARKDOWN, parseBlock, parseBlocks, parseMarkdown, safeHref, safeImageUrl } from './markdown.js';
export type { MdBlockPart, MdNode, MdTag } from './markdown.js';
export { colourFile, MAX_HIGHLIGHT, MAX_HIGHLIGHT_LINES, tokensOf } from './shiki.js';
export type { Token } from './shiki.js';
export { languageOf, languageOfFile } from './languages.js';
export type { Language } from './languages.js';
export { parseDiff } from './diff.js';
export type { DiffFile, DiffLine } from './diff.js';
export { RENDER_CONTEXT, renderNodes } from './vnodes.js';
export type { RenderContext } from './vnodes.js';

/** Gives every MessageText below the application's link handler and image resolver; call it in setup. */
export function provideRender(ctx: RenderContext): void {
  provide(RENDER_CONTEXT, ctx);
}
