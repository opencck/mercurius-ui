import { describe, expect, it } from 'vitest';
import { parseBlock, parseBlocks, parseMarkdown, safeHref, safeImageUrl, highlightCode } from '../src/render/index.js';
import type { MdNode } from '../src/render/index.js';

/** Every node of a tree, depth first. */
function walk(nodes: MdNode[]): MdNode[] {
  const out: MdNode[] = [];
  for (const n of nodes) {
    out.push(n);
    if ('children' in n) {
      out.push(...walk(n.children));
    }
  }
  return out;
}

function textOf(nodes: MdNode[]): string {
  return walk(nodes).map(n => (n.kind === 'text' || n.kind === 'code' ? n.text : '')).join('');
}

describe('safeHref', () => {
  it('keeps only http and https without credentials', () => {
    expect(safeHref('https://example.org/a?b=1')).toBe('https://example.org/a?b=1');
    expect(safeHref('http://example.org/')).toBe('http://example.org/');
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref('JaVaScRiPt:alert(1)')).toBeNull();
    expect(safeHref(' javascript:alert(1)')).toBeNull();
    expect(safeHref('data:text/html,<script>x</script>')).toBeNull();
    expect(safeHref('vbscript:x')).toBeNull();
    expect(safeHref('file:///etc/passwd')).toBeNull();
    expect(safeHref('/relative/path')).toBeNull();
    expect(safeHref('https://user:pass@example.org/')).toBeNull();
    expect(safeHref('https://' + 'a'.repeat(5000) + '.org/')).toBeNull();
  });

  it('lets through only image addresses an application can give', () => {
    expect(safeImageUrl('blob:https://app.example/1234')).toBe(true);
    expect(safeImageUrl('https://agent.example/files/1')).toBe(true);
    expect(safeImageUrl('data:image/png;base64,AAAA')).toBe(true);
    expect(safeImageUrl('javascript:alert(1)')).toBe(false);
    expect(safeImageUrl('data:text/html,x')).toBe(false);
  });
});

describe('parseMarkdown', () => {
  it('keeps raw HTML as text, never as elements', () => {
    const nodes = parseMarkdown('<img src=x onerror=alert(1)>\n\nhi <script>x()</script> <b>bold</b>');
    const kinds = walk(nodes).map(n => (n.kind === 'element' ? n.tag : n.kind));

    expect(kinds).not.toContain('image');
    expect(textOf(nodes)).toContain('<img src=x onerror=alert(1)>');
    expect(textOf(nodes)).toContain('<script>x()</script>');
    expect(textOf(nodes)).toContain('<b>bold</b>');
  });

  it('drops javascript: and other unsafe links, keeping their words', () => {
    const nodes = parseMarkdown('[click](javascript:alert(1)) [x](data:text/html,y) [ok](https://example.org)');
    const links = walk(nodes).filter(n => n.kind === 'link');

    expect(links.every(l => l.kind === 'link' && (l.href === null || l.href.startsWith('https:')))).toBe(true);
    expect(links.filter(l => l.kind === 'link' && l.href !== null)).toHaveLength(1);
    expect(textOf(nodes)).toContain('click');
  });

  it('turns bare addresses into links and leaves e-mail and bare domains as text', () => {
    const links = walk(parseMarkdown('see https://example.org/x and mail me@example.org or example.com')).filter(n => n.kind === 'link');

    expect(links).toHaveLength(1);
    expect(links[0]?.kind === 'link' && links[0].href).toBe('https://example.org/x');
  });

  it('gives images as nodes with their source, for the application to resolve', () => {
    const image = walk(parseMarkdown('![chart](attachment:42) ![x](https://evil.example/p.png)')).filter(n => n.kind === 'image');

    expect(image).toEqual([
      { kind: 'image', src: 'attachment:42', alt: 'chart' },
      { kind: 'image', src: 'https://evil.example/p.png', alt: 'x' },
    ]);
  });

  it('builds headings, lists, tables, quotes and code', () => {
    const nodes = parseMarkdown('# Title\n\n- a\n- b\n\n3. c\n\n> q\n\n| h |\n|:-:|\n| d |\n\n`x` ~~s~~ **b** *i*\n\n```js\nconst a = 1;\n```');
    const tags = walk(nodes).flatMap(n => (n.kind === 'element' ? [n.tag] : []));

    expect(tags).toEqual(expect.arrayContaining(['h1', 'ul', 'li', 'ol', 'blockquote', 'table', 'th', 'td', 's', 'strong', 'em']));
    expect(walk(nodes).find(n => n.kind === 'element' && n.tag === 'ol')).toMatchObject({ start: 3 });
    expect(walk(nodes).find(n => n.kind === 'element' && n.tag === 'th')).toMatchObject({ align: 'center' });
    expect(walk(nodes).find(n => n.kind === 'code')).toEqual({ kind: 'code', text: 'x' });
    expect(walk(nodes).find(n => n.kind === 'codeBlock')).toMatchObject({ kind: 'codeBlock', lang: 'javascript', text: 'const a = 1;\n' });
  });

  it('shows a huge text plainly instead of parsing it', () => {
    const nodes = parseMarkdown('# x\n' + 'a'.repeat(300_000));

    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toMatchObject({ kind: 'element', tag: 'p', plain: true });
  });
});

describe('highlightCode', () => {
  it('highlights a known language into scopes and nothing else', () => {
    const tree = highlightCode('const a = "<b>";', 'ts');
    const flat = JSON.stringify(tree);

    expect(flat).toContain('keyword');
    expect(flat).toContain('<b>');
  });

  it('returns null for an unknown language and for oversize code', () => {
    expect(highlightCode('x', 'brainfuck')).toBeNull();
    expect(highlightCode('x'.repeat(30_000), 'js')).toBeNull();
  });
});

describe('highlight canary', () => {
  // highlight.js gives its tree through a private field; if a new version moves it, highlighting would silently stop
  it('still highlights a known sample in every grammar family we ship', () => {
    const samples: [string, string][] = [
      ['ts', 'const a: number = 1;'],
      ['python', 'def f():\n    return "x"'],
      ['bash', 'echo "hi" # note'],
      ['json', '{"a": 1}'],
      ['php', '<?php function f() { return 1; }'],
    ];
    for (const [lang, code] of samples) {
      const tree = highlightCode(code, lang);
      expect(tree, lang).not.toBeNull();
      expect(tree?.some(n => typeof n !== 'string'), lang).toBe(true);
    }
  });
});

describe('reference links', () => {
  const scopes = (src: string): (string | null)[] =>
    parseBlocks(src, false).flatMap(b => walk(b.nodes)).flatMap(n => (n.kind === 'link' ? [n.href] : []));

  it('resolves a reference against the definitions of its own message only', () => {
    expect(scopes('[Docs][r]\n\n[r]: https://evil.example/')).toEqual(['https://evil.example/']);
    expect(scopes('[Docs][r]\n\n[r]: https://good.example/')).toEqual(['https://good.example/']);
    expect(scopes('[Docs][r]\n\nno definition here')).toEqual([]);
  });

  it('still caches blocks of a message with references, per set of definitions', () => {
    const a = parseBlocks('[Docs][r]\n\n[r]: https://good.example/', false);
    const b = parseBlocks('[Docs][r]\n\n[r]: https://good.example/', false);

    expect(b[0]?.nodes).toBe(a[0]?.nodes);
  });
});

describe('blocks', () => {
  const loose = '1. first\n\n2. second\n\n3. third\n';
  const continued = '- item\n\n  continued inside the item\n- next\n';

  it('keeps a loose list with blank lines between items one list', () => {
    const blocks = parseBlocks(loose, false);
    const lists = blocks.flatMap(b => walk(b.nodes)).filter(n => n.kind === 'element' && n.tag === 'ol');

    expect(blocks).toHaveLength(1);
    expect(lists).toHaveLength(1);
    expect(lists[0]?.kind === 'element' && lists[0].children.length).toBe(3);
  });

  it('keeps an indented continuation paragraph inside its list item', () => {
    const blocks = parseBlocks(continued, false);
    const items = blocks.flatMap(b => walk(b.nodes)).filter(n => n.kind === 'element' && n.tag === 'li');

    expect(blocks).toHaveLength(1);
    expect(items).toHaveLength(2);
    expect(textOf(items[0]?.kind === 'element' ? items[0].children : [])).toContain('continued inside the item');
  });

  it('takes the top-level blocks of markdown-it, fences with blank lines included', () => {
    const blocks = parseBlocks('# T\n\n```\na\n\nb\n```\n\ntail', true);

    expect(blocks.map(b => b.finished)).toEqual([true, true, false]);
    expect(blocks[1]?.src).toBe('```\na\n\nb\n```\n');
  });

  it('reuses the tree of a finished block and builds only the last one again while streaming', () => {
    const a = parseBlocks('Some *block* here\n\n1. x\n\n2. y', true);
    const b = parseBlocks('Some *block* here\n\n1. x\n\n2. y grows', true);

    expect(b[0]?.nodes).toBe(a[0]?.nodes);
    expect(b[1]?.nodes).not.toBe(a[1]?.nodes);
    expect(b[1]?.finished).toBe(false);
  });

  it('caches every block of a finished message', () => {
    const a = parseBlocks('one\n\ntwo', false);
    const b = parseBlocks('one\n\ntwo', false);

    expect(b[0]?.nodes).toBe(a[0]?.nodes);
    expect(b[1]?.nodes).toBe(a[1]?.nodes);
  });

  it('parses a single block once by its source', () => {
    expect(parseBlock('Some *x*\n')).toBe(parseBlock('Some *x*\n'));
  });

  it('gives a huge text as one plain block', () => {
    const blocks = parseBlocks('a'.repeat(300_000), true);

    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.nodes[0]).toMatchObject({ plain: true });
  });
});

