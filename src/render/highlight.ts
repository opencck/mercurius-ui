// Code highlighting without markup: highlight.js core with a fixed set of grammars, read back as a tree of scopes
// and text, so the code is drawn by components and never through innerHTML.
// spec: brief/client-app.md#рендер-ответа-и-быстродействие — подсветка кода без eval
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import go from 'highlight.js/lib/languages/go';
import ini from 'highlight.js/lib/languages/ini';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import php from 'highlight.js/lib/languages/php';
import python from 'highlight.js/lib/languages/python';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

/** A piece of highlighted code: plain text or a scope (keyword, string…) with its own pieces. */
export type HlNode = string | { scope: string; children: HlNode[] };

/** Longer code is shown plain: grammars are regular expressions, and the answer is untrusted. */
export const MAX_HIGHLIGHT = 20_000;

// One instance of our own: an application that uses highlight.js elsewhere keeps its own configuration.
const hl = hljs.newInstance();
const grammars = { bash, css, diff, dockerfile, go, ini, javascript, json, markdown, php, python, sql, typescript, xml, yaml };
for (const [name, grammar] of Object.entries(grammars)) {
  hl.registerLanguage(name, grammar);
}
hl.configure({ ignoreUnescapedHTML: true });

/** The name of a grammar for the word after ``` (aliases such as ts, sh, html included), or '' when there is none. */
export function codeLanguage(info: string): string {
  const word = info.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  if (word === '' || word.length > 32) {
    return '';
  }
  const grammar = hl.getLanguage(word);
  if (grammar === undefined) {
    return '';
  }
  // the registered name, not the alias: the same block gets the same class whatever the author wrote
  return Object.keys(grammars).find(name => hl.getLanguage(name) === grammar) ?? '';
}

interface DataNode { scope?: unknown; children?: unknown }

function toTree(node: DataNode, depth: number): HlNode[] {
  if (depth > 64 || !Array.isArray(node.children)) {
    return [];
  }
  const out: HlNode[] = [];
  for (const child of node.children as unknown[]) {
    if (typeof child === 'string') {
      out.push(child);
    } else if (typeof child === 'object' && child !== null) {
      const sub = child as DataNode;
      const children = toTree(sub, depth + 1);
      // a scope comes from our grammars, not from the code; still only plain words reach a class name
      const scope = typeof sub.scope === 'string' ? sub.scope.replace(/[^a-z0-9_.:-]/gi, '') : '';
      out.push(...(scope === '' ? children : [{ scope, children }]));
    }
  }
  return out;
}

/**
 * Highlights code of a known language into a tree of scopes; null — show it plain (unknown language, too long, or the
 * grammar gave up).
 */
export function highlightCode(code: string, info: string): HlNode[] | null {
  const language = codeLanguage(info);
  if (language === '' || code.length > MAX_HIGHLIGHT) {
    return null;
  }
  try {
    const result = hl.highlight(code, { language, ignoreIllegals: true });
    // the default emitter keeps the tree in `root` (highlight.js TokenTreeEmitter); read it defensively
    const root = (result._emitter as unknown as { root?: DataNode }).root;
    return root === undefined ? null : toTree(root, 0);
  } catch {
    return null;
  }
}
