import { describe, expect, it } from 'vitest';
import { FILES } from '../../src/files/icon-table.js';
import { folderTone, iconOf } from '../../src/files/icons.js';

describe('icons of files', () => {
  it('knows special names and extensions', () => {
    const icon = (path: string): string => iconOf(path, 'file').icon;
    expect(icon('src/App.php')).toBe('php');
    expect(icon('a/Panel.vue')).toBe('vue');
    expect(icon('main.ts')).toBe('ts');
    expect(icon('Dockerfile')).toBe('docker');
    expect(icon('README.md')).toBe('book');
    expect(icon('notes.md')).toBe('markdown');
    expect(icon('.gitignore')).toBe('git');
    expect(icon('package.json')).toBe('npm');
    expect(icon('composer.json')).toBe('composer');
    expect(icon('.env')).toBe('dotenv');
  });

  it('leaves an unknown file and an ordinary folder to the own icons', () => {
    expect(iconOf('some.unknownext', 'file').icon).toBe('');
    expect(iconOf('src', 'folder').icon).toBe('');
    expect(iconOf('.git', 'folder').icon).toBe('git');
  });

  it('gives the tone of the dark and of the light theme', () => {
    expect(iconOf('src/App.php', 'file').tone).toBe('m-fc-dark-blue');
    expect(iconOf('.bzr', 'folder').tone).toBe('m-fc-medium-yellow_dark-yellow');
  });

  it('is quick on many names and on a hostile one', () => {
    const from = performance.now();
    for (let i = 0; i < 3000; i++) {
      iconOf(`dir/file${i}.unknown${i}`, 'file');
    }
    iconOf('a.'.repeat(20_000), 'file');
    iconOf(' '.repeat(50_000) + 'x', 'file');
    expect(performance.now() - from).toBeLessThan(2000);
  });

  it('finds the same as the rules asked one by one', () => {
    for (const path of ['src/App.php', '.env', 'a/.github/workflows/ci.yml', 'Makefile', 'x.test.ts', 'go.mod', 'yarn.lock', 'a.b.c', 'data.unknownext', 'LICENSE', 'vite.config.ts', '.npmrc']) {
      const near = '/' + path;
      const rule = FILES.find(r => r[0].test(r[3] === 1 ? near : path.split('/').at(-1)!));
      expect(iconOf(path, 'file').icon, path).toBe(rule?.[1] ?? '');
    }
    expect(FILES.every(r => !r[0].global)).toBe(true);
  });

  it('marks known folders with a colour', () => {
    expect(folderTone('src')).not.toBe('');
    expect(folderTone('Tests')).toBe(folderTone('test'));
    expect(folderTone('whatever')).toBe('');
  });
});
