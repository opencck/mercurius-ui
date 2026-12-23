// The tree of an answer → Vue nodes. Only the elements of MdNode are created, text goes in as text children, and no
// node gets innerHTML. A link has no href: it opens only through the application's handler, which asks before going
// (a middle click or a dragged link cannot skip the question). An image shows only when the application resolves its
// source to its own file.
// spec: brief/client-app.md#рендер-ответа-и-быстродействие — ссылка только http(s) и с подтверждением, картинка только свой файл
import { h } from 'vue';
import type { InjectionKey, VNode, VNodeChild } from 'vue';
import { t } from '../i18n.js';
import CodeBlock from './CodeBlock.js';
import DiffBlock from './DiffBlock.js';
import PathCode from './PathCode.js';
import { safeImageUrl } from './markdown.js';
import type { MdNode } from './markdown.js';
import { isPath } from './path.js';

/** What the application gives the render: both are optional, without them links and images stay text. */
export interface RenderContext {
  /** asks the person and opens an http(s) address outside the app; the library never navigates itself */
  openLink?: (url: string) => void;
  /** the address to show an image from when the source is the application's own file; null — not ours, show text */
  resolveImage?: (src: string) => string | null;
  /** what the application itself opens for an address, with no question; null — an address like any other */
  ownLink?: (url: string) => (() => void) | null;
}

export const RENDER_CONTEXT: InjectionKey<RenderContext> = Symbol('mercurius.render');

function link(href: string | null, children: VNodeChild[], ctx: RenderContext): VNode {
  const open = ctx.openLink;
  if (href === null) {
    return h('span', { class: 'm-md-link-off' }, children);
  }
  const mine = ctx.ownLink?.(href) ?? null;
  if (mine === null && open === undefined) {
    // nobody to ask: the address is shown so it can be copied
    return h('span', { class: 'm-md-link-off' }, [...children, ' (', href, ')']);
  }
  const go = mine ?? ((): void => open?.(href));
  return h('a', {
    class: 'm-md-link',
    role: 'link',
    tabindex: 0,
    // the address of a thing the application shows itself is not where the link leads
    ...(mine === null ? { title: href, 'data-href': href } : { 'data-run-link': '' }),
    onClick: (e: MouseEvent) => {
      e.preventDefault();
      go();
    },
    onKeydown: (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        go();
      }
    },
  }, children);
}

function image(src: string, alt: string, ctx: RenderContext): VNode {
  const resolved = src === '' ? null : ctx.resolveImage?.(src) ?? null;
  if (resolved !== null && safeImageUrl(resolved)) {
    return h('img', { class: 'm-md-image', src: resolved, alt, loading: 'lazy', referrerpolicy: 'no-referrer' });
  }
  return h('span', { class: 'm-md-image-off', title: src }, '[' + t('image') + (alt === '' ? '' : ': ' + alt) + ']');
}

/** Vue nodes for a tree of an answer; `waiting` — more text of it is coming, so its code is not coloured yet. */
export function renderNodes(nodes: MdNode[], ctx: RenderContext, waiting = false): VNodeChild[] {
  return nodes.map((n): VNodeChild => {
    switch (n.kind) {
      case 'text':
        return n.text;
      case 'break':
        return h('br');
      case 'rule':
        return h('hr');
      case 'code':
        return isPath(n.text) ? h(PathCode, { text: n.text }) : h('code', { class: 'm-md-code-inline' }, n.text);
      case 'codeBlock':
        return h(CodeBlock, { text: n.text, lang: n.lang, waiting });
      case 'diff':
        return n.files.map((file, i) => h(DiffBlock, { key: i, file, waiting }));
      case 'image':
        return image(n.src, n.alt, ctx);
      case 'link':
        return link(n.href, renderNodes(n.children, ctx, waiting), ctx);
      case 'element': {
        const cls = [n.align === undefined ? '' : 'm-md-' + n.align, n.plain === true ? 'm-md-plain' : ''].filter(c => c !== '');
        return h(n.tag, { class: cls.length === 0 ? undefined : cls, start: n.start }, renderNodes(n.children, ctx, waiting));
      }
    }
  });
}
