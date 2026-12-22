// Markdown of an answer → a tree of allowed nodes. The text comes from a model and from other people, so it is
// parsed with HTML off and every token is mapped onto a short list of nodes; whatever is not on the list becomes
// text. Links keep only http(s) without credentials; images keep their source for the application to resolve.
// spec: brief/client-app.md#рендер-ответа-и-быстродействие — рендер ответа
// ref: references/hermes-agent/apps/desktop/src/components/assistant-ui/markdown-text.tsx@e96221fa:L285-L303
// (PreviewOnlyMarkdownLink) — only an explicit http(s) URL without username or password becomes a link; Hermes also
// refuses private-network hosts, we do not: the agent's own server is often on such an address.
import MarkdownIt from 'markdown-it';
import type { Env, Token } from 'markdown-it';
import { parseDiff, type DiffFile } from './diff.js';
import { fenceJson, prettyJson } from './json.js';
import { languageOf } from './languages.js';

/** Elements a rendered answer may contain. */
export type MdTag =
  | 'p' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'blockquote' | 'ul' | 'ol' | 'li'
  | 'table' | 'thead' | 'tbody' | 'tr' | 'th' | 'td' | 'strong' | 'em' | 's';

/** A node of a rendered answer. */
export type MdNode =
  | { kind: 'text'; text: string }
  | { kind: 'break' }
  | { kind: 'rule' }
  | { kind: 'element'; tag: MdTag; children: MdNode[]; start?: number; align?: 'left' | 'center' | 'right'; plain?: boolean }
  /** href null — the address was not allowed; the words stay */
  | { kind: 'link'; href: string | null; children: MdNode[] }
  | { kind: 'image'; src: string; alt: string }
  | { kind: 'code'; text: string }
  /** `lang` — the word after ``` */
  | { kind: 'codeBlock'; lang: string; text: string }
  /** a ```diff block with changed lines in it */
  | { kind: 'diff'; files: DiffFile[] };

/** Longer text is shown as plain text: it is not parsed at all. */
export const MAX_MARKDOWN = 200_000;
const MAX_URL = 2048;

const TAGS = new Set<string>(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'strong', 'em', 's']);

const md = new MarkdownIt('default', { html: false, linkify: true, typographer: false, breaks: true, maxNesting: 32 });
// a bare domain or e-mail stays text: only an address with its scheme turns into a link
md.linkify.set({ fuzzyLink: false, fuzzyEmail: false });

/** The address of a link if it may be opened: http or https, no username or password, not too long; else null. */
export function safeHref(raw: string): string | null {
  const value = raw.trim();
  if (value.length > MAX_URL || !/^https?:\/\//i.test(value)) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username !== '' || url.password !== '') {
    return null;
  }
  return url.href;
}

/** Whether an image address given by the application may go into src: blob, http(s) or a data image. */
export function safeImageUrl(url: string): boolean {
  return /^(blob:|https?:\/\/|data:image\/(png|jpeg|gif|webp|avif);)/i.test(url) && url.length <= 8 * 1024 * 1024;
}

function attr(token: Token, name: string): string {
  return String(token.attrGet(name) ?? '');
}

function align(token: Token): 'left' | 'center' | 'right' | undefined {
  const m = /text-align:\s*(left|center|right)/.exec(attr(token, 'style'));
  return m?.[1] as 'left' | 'center' | 'right' | undefined;
}

function plainText(tokens: Token[] | null): string {
  return (tokens ?? []).map(t => (t.children !== null ? plainText(t.children) : t.content)).join('');
}

/** Builds the tree from the flat token list of markdown-it (opening and closing tokens nest). */
function build(tokens: Token[]): MdNode[] {
  const root: MdNode[] = [];
  const stack: MdNode[][] = [root];
  const top = (): MdNode[] => stack[stack.length - 1] ?? root;

  for (const token of tokens) {
    if (token.nesting === 1) {
      let children: MdNode[] = [];
      if (token.type === 'link_open') {
        top().push({ kind: 'link', href: safeHref(attr(token, 'href')), children });
      } else if (TAGS.has(token.tag) && !token.hidden) {
        const node: MdNode = { kind: 'element', tag: token.tag as MdTag, children };
        if (token.tag === 'ol') {
          const start = Number.parseInt(attr(token, 'start'), 10);
          if (Number.isFinite(start) && start >= 0 && start <= 1e9 && start !== 1) {
            node.start = start;
          }
        }
        const a = token.tag === 'th' || token.tag === 'td' ? align(token) : undefined;
        if (a !== undefined) {
          node.align = a;
        }
        top().push(node);
      } else {
        // a hidden paragraph of a tight list, or an element not on the list: its content goes to the parent
        children = top();
      }
      stack.push(children);
      continue;
    }
    if (token.nesting === -1) {
      if (stack.length > 1) {
        stack.pop();
      }
      continue;
    }
    switch (token.type) {
      case 'inline':
        top().push(...build(token.children ?? []));
        break;
      case 'text':
        if (token.content !== '') {
          top().push({ kind: 'text', text: token.content });
        }
        break;
      case 'softbreak':
      case 'hardbreak':
        top().push({ kind: 'break' });
        break;
      case 'hr':
        top().push({ kind: 'rule' });
        break;
      case 'code_inline':
        top().push({ kind: 'code', text: token.content });
        break;
      case 'fence':
      case 'code_block': {
        const lang = token.type === 'fence' ? (token.info.trim().split(/\s+/)[0] ?? '').slice(0, 32) : '';
        const files = languageOf(lang) === 'diff' ? parseDiff(token.content) : [];
        // spec: brief/client-app.md#json-в-ленте (main repository) — JSON in a block is indented, marked or not
        const json = files.length === 0 && (lang === '' || languageOf(lang) === 'json') ? prettyJson(token.content) : null;
        top().push(files.length > 0 ? { kind: 'diff', files } : json !== null ? { kind: 'codeBlock', lang: 'json', text: json } : { kind: 'codeBlock', lang, text: token.content });
        break;
      }
      case 'image':
        top().push({ kind: 'image', src: attr(token, 'src').slice(0, MAX_URL), alt: plainText(token.children).slice(0, 500) });
        break;
      default:
        // html_block / html_inline cannot appear with html off; any other token shows its source as text
        if (token.content !== '') {
          top().push({ kind: 'text', text: token.content });
        }
    }
  }
  return root;
}

/** Parses Markdown into the tree of allowed nodes; a text over MAX_MARKDOWN becomes one plain paragraph. */
export function parseMarkdown(src: string): MdNode[] {
  if (src.length > MAX_MARKDOWN) {
    return [{ kind: 'element', tag: 'p', plain: true, children: [{ kind: 'text', text: src }] }];
  }
  return jsonBlock(src) ?? build(md.parse(fenceJson(src), {}));
}

/** A message that is JSON as a whole: one block of code instead of a paragraph of braces. */
function jsonBlock(src: string): MdNode[] | null {
  const json = prettyJson(src);
  return json === null ? null : [{ kind: 'codeBlock', lang: 'json', text: json }];
}

// Finished blocks by their source: a message drawn again (scrolled back into view, another panel) is not parsed again.
const CACHE_SIZE = 1000;
const MAX_CACHED = 64 * 1024;
const cache = new Map<string, MdNode[]>();

function cached(src: string): MdNode[] | undefined {
  const hit = cache.get(src);
  if (hit !== undefined) {
    // most recently used goes last; the first one is evicted
    cache.delete(src);
    cache.set(src, hit);
  }
  return hit;
}

function remember(src: string, nodes: MdNode[]): MdNode[] {
  if (src.length <= MAX_CACHED) {
    cache.set(src, nodes);
    if (cache.size > CACHE_SIZE) {
      const oldest = cache.keys().next();
      if (oldest.done !== true) {
        cache.delete(oldest.value);
      }
    }
  }
  return nodes;
}

/** Parses a finished block once; the same source gives back the same tree. */
export function parseBlock(src: string): MdNode[] {
  return cached(src) ?? remember(src, parseMarkdown(src));
}

/** A top-level block of a message: its source lines, its tree, and whether more text can still change it. */
export interface MdBlockPart {
  src: string;
  nodes: MdNode[];
  finished: boolean;
}

/**
 * Splits a message into the top-level blocks markdown-it itself sees (by the line ranges of the level-0 tokens), so a
 * loose list or a list item with an indented continuation stays one block. While the answer streams the last block
 * may still change: it is built anew; every other block is finished and its tree comes from the cache by its source
 * and the message's reference definitions, the same array each time, so its block component is not rendered again. The whole text is parsed on each call —
 * linear and cheap next to rendering; what is saved is building trees and rendering finished blocks.
 * spec: brief/client-app.md#рендер-ответа-и-быстродействие — законченные блоки Markdown не разбираются заново
 * ref: references/hermes-agent/ui-tui/src/components/streamingMarkdown.tsx@e96221fa:L1-L35 — finished top-level
 * blocks frozen and only the tail redone; Hermes decides "finished" with its own blank-line scanner, which splits
 * loose lists, we take markdown-it's block tokens instead.
 */
export function parseBlocks(src: string, streaming: boolean): MdBlockPart[] {
  if (src.length > MAX_MARKDOWN) {
    return [{ src, nodes: parseMarkdown(src), finished: !streaming }];
  }
  // a text still being written is not JSON yet, and one that is for a moment would change its look twice
  const whole = streaming ? null : jsonBlock(src);
  if (whole !== null) {
    return [{ src, nodes: cached(src) ?? remember(src, whole), finished: true }];
  }
  // JSON among the words of the message gets blocks of its own; what has ended stays the same while the tail grows
  src = fenceJson(src);
  const env: Env = {};
  const tokens = md.parse(src, env);
  // A reference link [text][label] resolves against definitions anywhere in the message, so a block's tree depends on
  // them too: they are part of the cache key, or one message's definition would show up in another's cached link.
  const refs = env.references === undefined ? '' : JSON.stringify(env.references);
  // start offset of every line, to cut a block's source by its map
  const starts = [0];
  for (let i = src.indexOf('\n'); i !== -1; i = src.indexOf('\n', i + 1)) {
    starts.push(i + 1);
  }
  const at = (line: number): number => starts[line] ?? src.length;

  const groups: { from: number; to: number; begin: number; end: number }[] = [];
  for (let i = 0; i < tokens.length;) {
    const first = tokens[i];
    let j = i;
    if (first?.nesting === 1) {
      // to the matching closing token of the same level
      let depth = 0;
      for (; j < tokens.length; j++) {
        depth += tokens[j]?.nesting ?? 0;
        if (depth === 0) {
          break;
        }
      }
    }
    const map = first?.map ?? null;
    groups.push({ from: i, to: Math.min(j, tokens.length - 1), begin: map?.[0] ?? 0, end: map?.[1] ?? starts.length });
    i = j + 1;
  }

  return groups.map((g, k) => {
    const part = src.slice(at(g.begin), at(g.end));
    const key = refs === '' ? part : refs + '\u0000' + part;
    const finished = !streaming || k < groups.length - 1;
    if (finished) {
      const hit = cached(key);
      if (hit !== undefined) {
        return { src: part, nodes: hit, finished };
      }
    }
    const nodes = build(tokens.slice(g.from, g.to + 1));
    return { src: part, nodes: finished ? remember(key, nodes) : nodes, finished };
  });
}
