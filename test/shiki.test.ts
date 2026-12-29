// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { parseDiff } from '../src/render/diff.js';
import { GRAMMARS, languageOf, languageOfFile, type Language } from '../src/render/languages.js';
import { isPath } from '../src/render/path.js';
import { cachedTokens, colourFile, MAX_HIGHLIGHT, MAX_HIGHLIGHT_LINES, tokensOf, type Token } from '../src/render/shiki.js';

const roleOf = (lines: Token[][] | null, word: string): string | undefined => lines?.flat().find(t => t.text.trim() === word)?.role;

// spec: brief/client-app.md#код-и-diff (main repository)
describe('the language of code', () => {
  it('is found by the word after ``` and by the name of a file', () => {
    expect(['ts', 'TypeScript', 'sh', 'yml', 'ts {1,3}', 'js:title', 'c++', 'brainfuck', '', 'constructor'].map(languageOf))
      .toEqual(['typescript', 'typescript', 'bash', 'yaml', 'typescript', 'javascript', 'c', '', '', '']);
    expect(['src/A.vue', 'C:\\x\\b.PHP', 'Dockerfile', 'a/.env.local', 'Makefile', 'README', 'x.unknown'].map(languageOfFile))
      .toEqual(['vue', 'php', 'dockerfile', 'ini', 'make', '', '']);
  });
});

describe('coloured code', () => {
  it('tells an import from a declaration, as the palette does', async () => {
    const lines = await tokensOf("import type { A } from './a.js';\nconst b = { c: 1 }; // note", 'typescript');
    expect(lines).toHaveLength(2);
    expect(['import', 'type', 'A', 'from', 'const', '// note', 'b'].map(w => roleOf(lines, w)))
      .toEqual(['keyword', 'type', 'name', 'keyword', 'type', 'comment', undefined]);
    expect(lines!.flat().every(t => !('color' in t)), 'a piece tells its role, the theme gives the colour').toBe(true);
    expect(lines!.map(l => l.map(t => t.text).join('')).join('\n'), 'not a character is lost').toBe("import type { A } from './a.js';\nconst b = { c: 1 }; // note");
  });

  it('colours the script of a Vue file as code', async () => {
    const lines = await tokensOf('<script setup lang="ts">\nconst a = 1;\n</script>\n<template><b :a="a" /></template>', 'vue');
    expect(roleOf(lines, 'const')).toBe('type');
  });

  it('goes on with the same state over the parts a long block is done in', async () => {
    const code = '/*\n' + 'inside\n'.repeat(300) + '*/\nconst a = 1;';
    const lines = await tokensOf(code, 'typescript');
    expect(lines).toHaveLength(303);
    expect(roleOf(lines!.slice(250, 251), 'inside')).toBe('comment');
    expect(roleOf(lines!.slice(302), 'const')).toBe('type');
  });

  it('gives up on what is too long or unknown, and keeps what it did', async () => {
    expect(await tokensOf('x', '')).toBeNull();
    expect(await tokensOf('x'.repeat(MAX_HIGHLIGHT + 1), 'json')).toBeNull();
    expect(await tokensOf('\n'.repeat(MAX_HIGHLIGHT_LINES), 'json')).toBeNull();
    const first = await tokensOf('{"a": 1}', 'json');
    expect(cachedTokens('{"a": 1}', 'json')).toBe(first);
    expect(await tokensOf('{"a": 1}', 'json')).toBe(first);
  });

  it('gives up on a block that takes too long, and does not try it again', async () => {
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => (now += 1000));
    expect(await tokensOf('{"slow": 1}\n\n\n\n', 'json')).toBeNull();
    clock.mockRestore();
    expect(await tokensOf('{"slow": 1}\n\n\n\n', 'json')).toBeNull();
    expect(await tokensOf('{"quick": 1}', 'json')).not.toBeNull();
  });

  it('colours hundreds of lines within the time of a block', async () => {
    expect(await tokensOf('const a = { b: 1 }; // c\n'.repeat(700).trim(), 'typescript')).toHaveLength(700);
  });

  it('has every grammar working on the engine without WebAssembly', async () => {
    const sample = '<?php\nfunction f($a) { return "x" + 1; } // y\n<b class="q">x</b>\n# t\nkey: 1\nSELECT 1;\n[s]\na = 1\n+ added\n- gone\nFROM x\n';
    for (const name of Object.keys(GRAMMARS) as Language[]) {
      const lines = await tokensOf(sample, name);
      expect(lines?.flat().some(t => t.role !== undefined), name).toBe(true);
    }
  }, 30_000);
});

describe('a diff', () => {
  it('leaves a diff over the bound as ordinary code: a piece of a patch must not look whole', () => {
    const diff = (n: number) => '@@ -1 +1 @@\n' + Array.from({ length: n }, () => '+x').join('\n');
    expect(parseDiff(diff(1999))[0]?.added).toBe(1999);
    expect(parseDiff(diff(2500))).toEqual([]);
  });

  it('is read into files with the numbers of their lines', () => {
    const files = parseDiff('diff --git a/a.ts b/a.ts\nindex 1..2 100644\n--- a/a.ts\n+++ b/a.ts\n@@ -1,3 +1,3 @@ fn\n one\n-two\n+TWO\n three\n@@ -10 +10,2 @@\n ten\n+eleven\n'
      + 'diff --git a/new.md b/new.md\nnew file mode 100644\n--- /dev/null\n+++ b/new.md\n@@ -0,0 +1 @@\n+hello\n\\ No newline at end of file\n');
    expect(files.map(f => [f.path, f.added, f.removed])).toEqual([['a.ts', 2, 1], ['new.md', 1, 0]]);
    expect(files[0]!.lines.map(l => [l.kind, l.text, l.oldNo ?? 0, l.newNo ?? 0])).toEqual([
      ['context', 'one', 1, 1], ['remove', 'two', 2, 0], ['add', 'TWO', 0, 2], ['context', 'three', 3, 3],
      ['gap', '', 0, 0], ['context', 'ten', 10, 10], ['add', 'eleven', 0, 11],
    ]);
  });

  it('is read without headers, and a text that changes nothing is not one', () => {
    expect(parseDiff('-a\n+b')).toEqual([{ path: null, added: 1, removed: 1, lines: [{ kind: 'remove', text: 'a' }, { kind: 'add', text: 'b' }] }]);
    expect(parseDiff('just\ntext')).toEqual([]);
    expect(parseDiff('--- a/gone.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-x')[0]?.path, 'a file taken away keeps its name').toBe('gone.txt');
  });
});

describe('a path in a line', () => {
  it('is told from words and code', () => {
    for (const path of ['src/app/a.ts', 'C:\\Users\\me\\ROADMAP.md', 'README.md', './run.sh', '/etc/nginx/conf.d', 'a.ts:12', '~/x', 'brief/a/b/']) {
      expect(isPath(path), path).toBe(true);
    }
    for (const word of ['import', 'and/or', 'application/json', 'console.log', '1.5', 'a b/c.ts', 'f()', 'https://a.b/c.md', '10/12/2026', '/', 'x'.repeat(300) + '/a.ts']) {
      expect(isPath(word), word).toBe(false);
    }
  });
});

describe('a coloured file', () => {
  it('is told in parts from the first line on, longer than a block may be', async () => {
    const lines = Array.from({ length: 3000 }, (_, i) => `const a${i} = ${i};`);
    const seen: number[] = [];
    const last = await new Promise<readonly Token[][]>((done) => {
      colourFile(lines, 'typescript', (part) => {
        seen.push(part.length);
        if (part.length === lines.length) {
          done(part);
        }
      });
    });
    expect(seen.length).toBeGreaterThan(1);
    expect(roleOf(last.slice(2999), 'const')).toBe('type');
  }, 20_000);

  it('says nothing after it was stopped or without a language', async () => {
    const part = vi.fn();
    colourFile(['const a = 1;'], 'typescript', part)();
    colourFile(['const a = 1;'], '', part);
    await new Promise(r => setTimeout(r, 300));
    expect(part).not.toHaveBeenCalled();
  });
});
