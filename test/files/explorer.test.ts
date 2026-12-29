import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExplorer, FILES_KEY } from '../../src/files/explorer.js';
import { decodeFolders, decodeFound, decodeSourceFile, decodeSources, type SourceEntry, type SourceFolder } from '../../src/protocol/index.js';
import { filePaneOf, isOwnPane, paneOfFile, sourceOfChat, chatOfSource } from '../../src/panes/panes.js';
import { memoryStorage } from '../../src/settings/index.js';

const SOURCE = 'sandbox:project:3';
const entry = (name: string, kind: 'file' | 'folder' = 'file'): SourceEntry => ({ name, kind, size: 1, modified: 1, repo: false, secret: false });
const ready = (path: string, ...items: SourceEntry[]): SourceFolder => ({ path, state: 'ready', repo: false, more: 0, items });
const settle = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) {
    await Promise.resolve();
  }
};

/** A disk of folders; `list` counts what it was asked. */
function disk(tree: Record<string, SourceEntry[]>) {
  const list = vi.fn((_s: string, paths: string[]) => Promise.resolve<SourceFolder[] | { error: string }>(
    paths.map(p => (Object.hasOwn(tree, p) ? ready(p, ...tree[p]!) : { path: p, state: 'failed' as const }))));
  return { tree, list };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the tree of a source', () => {
  it('reads a folder when it is opened and keeps what is open on the device', async () => {
    const storage = memoryStorage();
    const d = disk({ '': [entry('src', 'folder')], 'src': [entry('App.php')] });
    const tree = createExplorer({ source: SOURCE, list: d.list, storage });
    await settle();
    expect(d.list.mock.calls).toEqual([[SOURCE, ['']]]);
    tree.toggle('src', true);
    expect(tree.folders.value.get('src')?.state).toBe('reading');
    await settle();
    expect(tree.folders.value.get('src')?.entries.map(e => e.name)).toEqual(['App.php']);
    expect(JSON.parse(storage.get(FILES_KEY)!)).toEqual({ [SOURCE]: ['src'] });
    // the next one opens with it
    d.list.mockClear();
    const next = createExplorer({ source: SOURCE, list: d.list, storage });
    await settle();
    expect(d.list.mock.calls).toEqual([[SOURCE, ['', 'src']]]);
    expect(next.open.value.has('src')).toBe(true);
  });

  it('reads again what is in sight, several asks as one, and drops what is gone', async () => {
    const d = disk({ '': [entry('a', 'folder'), entry('b', 'folder')], 'a': [entry('in', 'folder')], 'a/in': [entry('x')], 'b': [] });
    const tree = createExplorer({ source: SOURCE, list: d.list, storage: memoryStorage() });
    await settle();
    tree.toggle('a', true);
    tree.toggle('a/in', true);
    tree.toggle('b', true);
    await settle();
    const before = tree.folders.value.get('b')?.entries;
    d.list.mockClear();
    d.tree[''] = [entry('b', 'folder')];
    delete d.tree.a;
    delete d.tree['a/in'];
    tree.refresh();
    tree.refresh();
    await vi.advanceTimersByTimeAsync(2000);
    expect(d.list).toHaveBeenCalledTimes(1);
    expect([...tree.folders.value.keys()].sort()).toEqual(['', 'b']);
    expect([...tree.open.value]).toEqual(['b']);
    expect(tree.folders.value.get('b')?.entries).toBe(before);
  });

  it('drops an answer a later one overtook', async () => {
    const answers: ((v: SourceFolder[]) => void)[] = [];
    const list = vi.fn(() => new Promise<SourceFolder[]>(done => answers.push(done)));
    const tree = createExplorer({ source: SOURCE, list, storage: memoryStorage() });
    tree.retry('');
    answers[1]!([ready('', entry('new'))]);
    await settle();
    answers[0]!([ready('', entry('old'))]);
    await settle();
    expect(tree.folders.value.get('')?.entries.map(e => e.name)).toEqual(['new']);
  });

  it('asks for a root that failed again, and not for ever', async () => {
    const list = vi.fn(() => Promise.resolve({ error: 'starting' }));
    const tree = createExplorer({ source: SOURCE, list, storage: memoryStorage() });
    await settle();
    expect(tree.folders.value.get('')?.state).toBe('failed');
    expect(tree.error.value).toBe('starting');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(list).toHaveBeenCalledTimes(6);
  });

  it('asks by sixteen and once more for what did not fit', async () => {
    const names = Array.from({ length: 20 }, (_, i) => 'd' + String(i));
    const storage = memoryStorage({ [FILES_KEY]: JSON.stringify({ [SOURCE]: names }) });
    let first = true;
    const list = vi.fn((_s: string, paths: string[]) => {
      const late = first ? paths.at(-1) : undefined;
      first = false;
      return Promise.resolve(paths.map((p): SourceFolder => (p === late ? { path: p, state: 'later' } : ready(p, ...(p === '' ? names.map(n => entry(n, 'folder')) : [])))));
    });
    const tree = createExplorer({ source: SOURCE, list, storage });
    await settle();
    expect(list.mock.calls.map(c => c[1].length)).toEqual([16, 6]);
    expect(names.every(n => tree.folders.value.get(n)?.state === 'ready')).toBe(true);
  });

  it('opens the folders above a file', async () => {
    const d = disk({ '': [entry('a', 'folder')], 'a': [entry('b', 'folder')], 'a/b': [entry('c')] });
    const tree = createExplorer({ source: SOURCE, list: d.list, storage: memoryStorage() });
    await settle();
    tree.reveal('a/b/c');
    await settle();
    expect([...tree.open.value]).toEqual(['a', 'a/b']);
  });
});

describe('answers of the explorer', () => {
  it('leaves out what is no name and what is no source', () => {
    const got = decodeFolders({ folders: [{ path: 'a/../b', state: 'ready', items: [] }, { path: '', state: 'ready', more: 2, items: [
      { name: '..', kind: 'folder' }, { name: 'a/b', kind: 'file' }, { name: 'ok', kind: 'file', size: 3, secret: true }, { name: 'x', kind: 'socket' }] }] });
    expect(got).toEqual([{ path: '', state: 'ready', repo: false, more: 2, items: [{ name: 'ok', kind: 'file', size: 3, modified: 0, repo: false, secret: true }] }]);
    expect(decodeSources({ items: [{ id: SOURCE, kind: 'sandbox', online: true }, { id: 'file:///etc', kind: 'sandbox' }] })).toEqual([{ id: SOURCE, kind: 'sandbox', online: true }]);
    expect(decodeFound({ items: [{ path: '../x', kind: 'file' }, { path: 'a/x', kind: 'file' }], more: true })).toEqual({ items: [{ path: 'a/x', kind: 'file', secret: false }], more: true });
  });

  it('takes only the path of a ticket of the agent', () => {
    const file = { path: 'a.txt', size: 1, kind: 'text', url: '/api/app/files/' + 'x'.repeat(32) };
    expect(decodeSourceFile(file)?.url).toBe(file.url);
    expect(decodeSourceFile({ ...file, url: 'https://elsewhere.example/x' })).toBeNull();
    expect(decodeSourceFile({ ...file, url: null, consent: true })).toMatchObject({ url: null, consent: true });
  });
});

describe('the pane of a file', () => {
  it('is written one way and read back', () => {
    const f = { view: 'text' as const, source: SOURCE, path: 'src/My File: v2.php' };
    expect(paneOfFile(f)).toBe('file:text:sandbox:project:3:/src/My File: v2.php');
    expect(filePaneOf(paneOfFile(f))).toEqual(f);
    expect(filePaneOf('file:text:sandbox:project:3:/../x')).toBeNull();
    expect(filePaneOf('ws:c1')).toBeNull();
    // a view of a later client is no chat either
    expect(isOwnPane('file:diff.head:sandbox:global:/a')).toBe(true);
  });

  it('names a source where a chat is asked for', () => {
    expect(sourceOfChat(chatOfSource(SOURCE, true))).toEqual({ source: SOURCE, consent: true });
    expect(sourceOfChat(chatOfSource(SOURCE))).toEqual({ source: SOURCE, consent: false });
    expect(sourceOfChat('ws:c1')).toBeNull();
  });
});
