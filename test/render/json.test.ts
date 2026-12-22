import { describe, expect, it } from 'vitest';
import { prettyJson } from '../../src/render/json.js';

// spec: brief/client-app.md#json-в-ленте (main repository)
describe('JSON shown as a block', () => {
  it('indents an object and a list, and leaves empty ones in one piece', () => {
    expect(prettyJson('{"a":1,"b":[true,null,{"c":"d"}],"e":{},"f":[]}')).toBe([
      '{', '  "a": 1,', '  "b": [', '    true,', '    null,', '    {', '      "c": "d"', '    }', '  ],', '  "e": {},', '  "f": []', '}',
    ].join('\n'));
    expect(prettyJson(' [1, 2]\n')).toBe('[\n  1,\n  2\n]');
    expect(prettyJson('{ }')).toBe('{}');
  });

  it('copies numbers and strings as they are written', () => {
    const text = '{"id":12345678901234567890,"rate":1.0,"exp":1e3,"s":"a, b: {\\"x\\"} [\\\\]","u":"\\u00e9 <script>"}';
    const pretty = prettyJson(text)!;
    expect(pretty).toContain('"id": 12345678901234567890,');
    expect(pretty).toContain('"rate": 1.0,');
    expect(pretty).toContain('"exp": 1e3,');
    expect(pretty).toContain('"s": "a, b: {\\"x\\"} [\\\\]",');
    expect(pretty).toContain('"u": "\\u00e9 <script>"');
    expect(JSON.parse(pretty)).toEqual(JSON.parse(text));
  });

  it('takes only a whole object or list: not a scalar, not a text that only looks like JSON', () => {
    for (const text of ['', '42', '"word"', 'true', '{a: 1}', '{"a": 1,}', '[1, 2', 'see {"a": 1}', '{"a": 1} and more']) {
      expect(prettyJson(text), text).toBeNull();
    }
  });

  it('refuses what is too long or too deep to draw', () => {
    expect(prettyJson('[' + '1,'.repeat(50) + '1]', 40)).toBeNull();
    expect(prettyJson('['.repeat(102) + ']'.repeat(102))).toBeNull();
    expect(prettyJson('['.repeat(101) + ']'.repeat(101))).not.toBeNull();
    expect(prettyJson('['.repeat(50_000) + ']'.repeat(50_000))).toBeNull();
  });
});

describe('JSON in an answer', () => {
  it('indents a block marked json or not marked at all, and names it json', async () => {
    const { parseMarkdown } = await import('../../src/render/index.js');
    for (const word of ['json', '', 'JSON']) {
      expect(parseMarkdown('```' + word + '\n{"a":1,"b":[2]}\n```'), word).toEqual([{ kind: 'codeBlock', lang: 'json', text: '{\n  "a": 1,\n  "b": [\n    2\n  ]\n}' }]);
    }
  });

  it('leaves a block of another language and a block that is not JSON as written', async () => {
    const { parseMarkdown } = await import('../../src/render/index.js');
    expect(parseMarkdown('```js\n{"a":1}\n```')).toEqual([{ kind: 'codeBlock', lang: 'js', text: '{"a":1}\n' }]);
    expect(parseMarkdown('```\n{"a":1}\n{"b":2}\n```')).toEqual([{ kind: 'codeBlock', lang: '', text: '{"a":1}\n{"b":2}\n' }]);
    expect(parseMarkdown('```json\n{"a":\n```')).toEqual([{ kind: 'codeBlock', lang: 'json', text: '{"a":\n' }]);
  });

  it('shows a message that is JSON as a whole as one block, once it is whole', async () => {
    const { parseBlocks, parseMarkdown } = await import('../../src/render/index.js');
    const block = [{ kind: 'codeBlock', lang: 'json', text: '{\n  "ok": true,\n  "items": []\n}' }];
    expect(parseMarkdown(' {"ok":true,"items":[]}\n')).toEqual(block);
    expect(parseBlocks('{"ok":true,"items":[]}', false).map(b => b.nodes)).toEqual([block]);
    expect(parseBlocks('{"ok":true,"items":[]}', true)[0]!.nodes[0]).toMatchObject({ kind: 'element', tag: 'p' });
    expect(parseMarkdown('The answer is {"ok":true}')[0]).toMatchObject({ kind: 'element', tag: 'p' });
  });
});

describe('JSON written among the words of a message', () => {
  const card = 'Подтвердите действие\n\nHTTP POST https://example.org/post\nИнструмент: http_request\nАргументы:\n{\n    "url": "https://example.org/post",\n    "headers": {\n        "A": "b"\n    }\n}\n\nПросит: Ann';

  it('becomes a block of its own: the lines of a card with the arguments of a tool', async () => {
    const { fenceJson } = await import('../../src/render/json.js');
    const { parseMarkdown } = await import('../../src/render/index.js');
    expect(fenceJson(card)).toBe('Подтвердите действие\n\nHTTP POST https://example.org/post\nИнструмент: http_request\nАргументы:\n\n```json\n{\n  "url": "https://example.org/post",\n  "headers": {\n    "A": "b"\n  }\n}\n```\n\n\nПросит: Ann');
    const nodes = parseMarkdown(card);
    expect(nodes.map(n => n.kind)).toEqual(['element', 'element', 'codeBlock', 'element']);
    expect(nodes[2]).toMatchObject({ lang: 'json' });
  });

  it('takes JSON that begins at the end of a line of words, and leaves the words', async () => {
    const { fenceJson } = await import('../../src/render/json.js');
    expect(fenceJson('http_request {\n  "a": [\n    1\n  ]\n}\nразрешено')).toBe('http_request\n\n```json\n{\n  "a": [\n    1\n  ]\n}\n```\n\nразрешено');
  });

  it('touches nothing that is not JSON, is already in a block, or is still being written', async () => {
    const { fenceJson } = await import('../../src/render/json.js');
    for (const text of [
      'plain words',
      'function f() {\n  return 1;\n}',
      '```js\nconst a = {\n  "b": 1\n}\n```',
      '~~~\n{\n  "b": 1\n}\n~~~',
      'Аргументы:\n{\n  "url": "x",',
      'one line {"a": 1} of words',
    ]) {
      expect(fenceJson(text), text).toBe(text);
    }
  });

  it('gives up after a number of tries, so a text of open brackets costs little', async () => {
    const { fenceJson } = await import('../../src/render/json.js');
    const text = 'x {\n'.repeat(5000);
    const started = Date.now();
    expect(fenceJson(text)).toBe(text);
    expect(Date.now() - started).toBeLessThan(500);
  });
});
