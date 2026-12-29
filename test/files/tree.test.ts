import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { describe, expect, it } from 'vitest';
import FileTree from '../../src/files/FileTree.vue';
import { rowsOfTree, type Folder } from '../../src/files/tree.js';

const file = (name: string) => ({ name, kind: 'file' as const });
const dir = (name: string) => ({ name, kind: 'folder' as const });
const folders = new Map<string, Folder>([
  ['', { state: 'ready', entries: [file('b.txt'), dir('src'), file('a10.txt'), file('a9.txt'), dir('docs')], more: 0 }],
  ['src', { state: 'ready', entries: [file('App.php')], more: 7 }],
  ['docs', { state: 'reading', entries: [], more: 0 }],
]);

describe('rows of the tree', () => {
  it('puts folders first, then by name, numbers as numbers', () => {
    expect(rowsOfTree(folders, new Set()).map(r => r.path)).toEqual(['docs', 'src', 'a9.txt', 'a10.txt', 'b.txt']);
  });

  it('opens folders in place and tells what is not there', () => {
    const rows = rowsOfTree(folders, new Set(['src', 'docs']));
    expect(rows.map(r => [r.kind, r.path, r.depth])).toEqual([
      ['folder', 'docs', 0], ['reading', 'docs', 1], ['folder', 'src', 0], ['file', 'src/App.php', 1], ['more', 'src', 1],
      ['file', 'a9.txt', 0], ['file', 'a10.txt', 0], ['file', 'b.txt', 0],
    ]);
  });

  it('says a folder is empty or could not be read', () => {
    const some = new Map<string, Folder>([
      ['', { state: 'ready', entries: [dir('a'), dir('b')], more: 0 }],
      ['a', { state: 'ready', entries: [], more: 0 }],
      ['b', { state: 'failed', entries: [], more: 0 }],
    ]);
    expect(rowsOfTree(some, new Set(['a', 'b'])).map(r => r.kind)).toEqual(['folder', 'empty', 'folder', 'failed']);
  });
});

describe('the tree', () => {
  const make = (open: string[] = [], selected: string | null = null) => mount(FileTree, {
    props: { folders, open: new Set(open), selected, label: 'Files' }, attachTo: document.body,
  });
  const names = (w: ReturnType<typeof make>) => w.findAll('[data-tree-row]').map(r => r.attributes('data-tree-row'));

  it('draws rows, opens a folder and a file', async () => {
    const w = make();
    expect(names(w)).toEqual(['docs', 'src', 'a9.txt', 'a10.txt', 'b.txt']);
    await w.get('[data-tree-row="src"]').trigger('click');
    expect(w.emitted('toggle')).toEqual([['src', true]]);
    await w.get('[data-tree-row="b.txt"]').trigger('click');
    expect(w.emitted('open')).toEqual([['b.txt', false]]);
    w.unmount();
  });

  it('goes by the keyboard', async () => {
    const w = make(['src'], 'src');
    const tree = w.get('[role="tree"]');
    await tree.trigger('keydown', { key: 'ArrowDown' });
    expect(w.emitted('select')!.at(-1)).toEqual(['src/App.php']);
    await w.setProps({ selected: 'src/App.php' });
    await tree.trigger('keydown', { key: 'Enter' });
    expect(w.emitted('open')).toEqual([['src/App.php', true]]);
    await tree.trigger('keydown', { key: 'ArrowLeft' });
    expect(w.emitted('select')!.at(-1)).toEqual(['src']);
    await w.setProps({ selected: 'src' });
    await tree.trigger('keydown', { key: 'ArrowLeft' });
    expect(w.emitted('toggle')!.at(-1)).toEqual(['src', false]);
    await tree.trigger('keydown', { key: 'End' });
    expect(w.emitted('select')!.at(-1)).toEqual(['b.txt']);
    await tree.trigger('keydown', { key: 'a' });
    expect(w.emitted('select')!.at(-1)).toEqual(['src/App.php']);
    w.unmount();
  });

  it('shows a hidden character of a name and keeps the name as text', async () => {
    const w = mount(FileTree, { props: { folders: new Map<string, Folder>([['', { state: 'ready', entries: [file('photo\u202Egpj.exe'), file('<b>x</b>')], more: 0 }]]), open: new Set<string>(), selected: null, label: 'Files' } });
    await nextTick();
    expect(w.text()).toContain('<b>x</b>');
    expect(w.text()).not.toContain('\u202E');
    expect(w.find('b').exists()).toBe(false);
    w.unmount();
  });
});
