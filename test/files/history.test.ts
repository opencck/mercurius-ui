import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createImages } from '../../src/app/images.js';
import CommitView from '../../src/files/CommitView.vue';
import ExplorerSide from '../../src/files/ExplorerSide.vue';
import { createHistory, foldersOf } from '../../src/files/history.js';
import HistoryPanel from '../../src/files/HistoryPanel.vue';
import FileView from '../../src/files/FileView.vue';
import { compareWith } from '../../src/files/compare.js';
import { setLook } from '../../src/files/look.js';
import { filePaneOf, isPanel, paneOfFile } from '../../src/panes/panes.js';
import { decodeCommit, decodeLog, decodeOldFile, type GitCommitRow, type GitLog } from '../../src/protocol/index.js';
import { fakeSession } from '../chat/fake-session.js';

const global = { plugins: [ui] };
const SOURCE = 'sandbox:project:3';
const hash = (c: string): string => c.repeat(40);
const row = (c: string, subject = 'commit ' + c, more: Partial<GitCommitRow> = {}): GitCommitRow => ({ hash: hash(c), parents: [], author: 'Ann', mail: 'ann@x', at: 1_700_000_000, refs: [], subject, path: null, ...more });
const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    await flushPromises();
  }
};
beforeEach(() => {
  localStorage.clear();
  setLook({ changed: false, split: false });
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('what the server tells of commits', () => {
  it('is checked field by field', () => {
    const good = { hash: hash('a'), parents: [hash('b'), 'x'], author: 'A', mail: 'm', at: 5, refs: [{ kind: 'tag', name: 'v1' }, { kind: 'evil', name: 'x' }], subject: 's', path: 'a.txt' };
    expect(decodeLog({ from: hash('a'), more: true, late: false, items: [good, { ...good, hash: 'main' }, { ...good, path: '../x' }] })).toEqual({
      from: hash('a'), more: true, late: false, items: [{ ...good, parents: [hash('b')], refs: [{ kind: 'tag', name: 'v1' }] }, { ...good, parents: [hash('b')], refs: [{ kind: 'tag', name: 'v1' }], path: null }],
    });
    expect(decodeLog({ from: '--all', items: [] })).toBeNull();
    expect(decodeCommit({ ...good, message: 's\n\nb', cut: false, more: false, files: [{ path: 'a', state: 'renamed', from: 'b', added: 1, removed: null }, { path: '/etc', state: 'added' }, { path: 'c', state: '?' }] })?.files)
      .toEqual([{ path: 'a', state: 'renamed', from: 'b', added: 1, removed: null }]);
    expect(decodeOldFile({ consent: true })).toEqual({ consent: true, size: 0, text: null });
    expect(decodeOldFile({ consent: false, size: 3, text: 'abc' })).toEqual({ consent: false, size: 3, text: 'abc' });
  });
});

describe('panes of commits', () => {
  it('are written one way and taken apart', () => {
    expect(isPanel('commits:project:3')).toBe(true);
    const commit = { view: 'commit' as const, hash: hash('a'), source: SOURCE, path: '' };
    expect(paneOfFile(commit)).toBe(`file:commit.${hash('a')}:${SOURCE}:/`);
    expect(filePaneOf(paneOfFile(commit))).toEqual(commit);
    expect(filePaneOf(`file:commit.main:${SOURCE}:/`)).toBeNull();
    expect(filePaneOf(`file:history:${SOURCE}:/`)).toBeNull();
    expect(filePaneOf(`file:history:${SOURCE}:/a/b`)).toEqual({ view: 'history', source: SOURCE, path: 'a/b' });
  });
});

describe('the list of commits', () => {
  it('goes on from the commit it began with, and starts anew for a search', async () => {
    const log = vi.fn((o: { from: string; skip: number; query: string }) => Promise.resolve<GitLog | { error: string }>({ from: hash('a'), more: o.skip === 0, late: false, items: [row(o.skip === 0 ? 'a' : 'b')] }));
    const h = createHistory(log);
    await h.start('', 'text');
    await h.next();
    await h.next();
    expect(log.mock.calls.map(c => [c[0].from, c[0].skip])).toEqual([['', 0], [hash('a'), 1]]);
    expect(h.items.value.map(i => i.hash)).toEqual([hash('a'), hash('b')]);
    let late: (v: GitLog) => void = () => undefined;
    log.mockImplementationOnce(() => new Promise(r => (late = r)));
    void h.start('old', 'text');
    await h.start('new', 'author');
    late({ from: hash('c'), more: false, late: false, items: [row('c')] });
    await settle();
    expect(h.items.value.map(i => i.hash)).toEqual([hash('a')]);
    expect(log.mock.calls.at(-1)![0]).toMatchObject({ query: 'new', by: 'author', from: '', skip: 0 });
  });

  it('says when the server did not get to the end, and shows a date a commit made up', async () => {
    const view = mount(HistoryPanel, { props: { session: session([row('a')], { late: true }), context: 'project:3' }, global, attachTo: document.body });
    await settle();
    expect(view.find('[data-history-none]').exists()).toBe(false);
    expect(decodeLog({ from: hash('a'), more: true, late: true, items: [{ ...row('a'), at: 99_999_999_999_999 }] })).toMatchObject({ late: true, items: [{ at: 8_640_000_000_000 }] });
    const none = mount(HistoryPanel, { props: { session: session([], { late: true }), context: 'project:3' }, global, attachTo: document.body });
    await settle();
    expect(none.get('[data-history-none]').text()).toContain('not all the commits');
  });

  it('puts files into folders', () => {
    const tree = foldersOf([{ path: 'src/a/x.ts' }, { path: 'src/y.ts', gone: true }, { path: 'z' }]);
    expect(tree.get('')!.entries.map(e => [e.name, e.kind])).toEqual([['src', 'folder'], ['z', 'file']]);
    expect(tree.get('src')!.entries.map(e => [e.name, e.gone === true])).toEqual([['a', false], ['y.ts', true]]);
  });
});

/** a source with a repository in the root and one inside */
function session(items: GitCommitRow[], o: { repos?: string[]; head?: string; late?: boolean } = {}) {
  const s = fakeSession({});
  const main = s.state.value.agents.main!;
  s.state.value = { ...s.state.value, agents: { ...s.state.value.agents, main: { ...main, features: [...main.features, 'explorer', 'explorer.git', 'explorer.history'] } } };
  s.calls.gitRepos.mockImplementation(() => Promise.resolve({ items: (o.repos ?? ['', 'web']).map(path => ({ path, kind: 'repository' as const, branch: 'master', head: 'abc' })), off: false, make: false }));
  s.calls.gitStatus.mockImplementation(() => Promise.resolve({ branch: 'master', head: o.head ?? hash('a'), upstream: '', ahead: 0, behind: 0, items: [], ignored: [], snapshots: [], more: false, staged: '' }));
  s.calls.gitLog.mockImplementation(() => Promise.resolve({ from: items[0]?.hash ?? '', more: false, late: o.late === true, items }));
  return s;
}

describe('the panel of history', () => {
  it('lists the commits of a repository and opens one', async () => {
    const s = session([row('a', 'fix <b>x</b>', { refs: [{ kind: 'head', name: 'master' }] }), row('b')]);
    const view = mount(HistoryPanel, { props: { session: s, context: 'project:3' }, global, attachTo: document.body });
    await settle();
    expect(s.calls.gitLog).toHaveBeenCalledWith(SOURCE, '', { path: '', from: '', skip: 0, query: '', by: 'text' });
    expect(view.findAll('[data-commit]').map(r => r.attributes('data-commit'))).toEqual([hash('a'), hash('b')]);
    expect(view.get('[data-commit]').text()).toContain('fix <b>x</b>');
    expect(view.get('[data-commit]').text()).toContain('master');
    await view.get(`[data-commit="${hash('b')}"]`).trigger('click');
    expect(view.emitted('open')).toEqual([[`file:commit.${hash('b')}:${SOURCE}:/`, 'preview']]);
    await view.get('[data-history-repo]').setValue('web');
    await settle();
    expect(s.calls.gitLog.mock.calls.at(-1)!.slice(0, 2)).toEqual([SOURCE, 'web']);
  });

  it('shows the history of a file by the names it had, and compares with the file of now', async () => {
    const s = session([row('a', 'one', { path: 'x/new.ts' }), row('b', 'two', { path: 'x/old.ts' })]);
    const view = mount(HistoryPanel, { props: { session: s, context: 'project:3', file: { source: SOURCE, path: 'web/x/new.ts' } }, global, attachTo: document.body });
    await settle();
    expect(s.calls.gitLog.mock.calls.at(-1)).toEqual([SOURCE, 'web', { path: 'x/new.ts', from: '', skip: 0, query: '', by: 'text' }]);
    await view.get(`[data-commit="${hash('b')}"]`).trigger('click');
    expect(view.emitted('open')).toEqual([[`file:commit.${hash('b')}:${SOURCE}:/web/x/old.ts`, 'preview']]);
    await view.get(`[data-commit="${hash('b')}"] [data-commit-compare]`).trigger('click');
    expect(view.emitted('open')!.at(-1)).toEqual([`file:text:${SOURCE}:/web/x/new.ts`, 'stay']);
  });

  it('says that there are new commits', async () => {
    const s = session([row('b')], { head: hash('c') });
    const view = mount(HistoryPanel, { props: { session: s, context: 'project:3' }, global, attachTo: document.body });
    await settle();
    // the list stands at its start: it is read anew by itself, once
    expect(s.calls.gitLog.mock.calls.length).toBe(2);
    expect(view.find('[data-commit]').exists()).toBe(true);
  });

  it('is not offered where there is no repository', async () => {
    const side = mount(ExplorerSide, { props: { session: session([], { repos: [] }), context: 'project:3' }, global, attachTo: document.body });
    await settle();
    expect(side.find('[data-side="commits"]').exists()).toBe(false);
    const with1 = mount(ExplorerSide, { props: { session: session([row('a')]), context: 'project:3' }, global, attachTo: document.body });
    await settle();
    await with1.get('[data-side="commits"]').trigger('click');
    await settle();
    expect(with1.find('[data-commit]').exists()).toBe(true);
  });
});

describe('the tab of a commit', () => {
  const images = () => createImages(() => Promise.resolve('/x'), () => Promise.resolve<Blob | null>(new Blob(['hello\nsame\n'], { type: 'text/plain' })));
  const commit = { ...row('a', 'fix it'), message: 'fix it\n\nhttps://x.y <img src=x>', cut: false, more: false, files: [
    { path: 'src/a.ts', state: 'modified' as const, from: null, added: 1, removed: 1 }, { path: '.env', state: 'renamed' as const, from: 'old.env', added: 0, removed: 0 }] };
  const open = (s: ReturnType<typeof session>, path: string) => mount(CommitView, { props: { session: s, file: { view: 'commit', hash: hash('a'), source: SOURCE, path } }, global, attachTo: document.body });
  function ready() {
    const s = session([]);
    s.calls.gitCommit.mockImplementation(() => Promise.resolve(commit));
    s.calls.gitFile.mockImplementation((_s: string, _r: string, _p: string, _v: string, consent = false) => Promise.resolve({ consent: false, size: 11, text: consent ? 'x' : 'hello\nsame\n' }));
    s.calls.gitDiff.mockImplementation((_s: string, _r: string, path: string, _b: string, consent = false) => Promise.resolve({ consent: path === '.env' && !consent, state: 'modified' as const, patch: '@@ -1,2 +1,2 @@\n-old\n+hello\n same\n', binary: false, cut: false }));
    return s;
  }

  it('tells of the commit as text, lists its files and draws the changes of one', async () => {
    const s = ready();
    const view = open(s, '');
    await settle();
    expect(s.calls.gitCommit).toHaveBeenCalledWith(SOURCE, '', hash('a'));
    expect(view.text()).toContain('https://x.y <img src=x>');
    expect(view.find('img').exists()).toBe(false);
    expect(view.find('a').exists()).toBe(false);
    await view.get('[data-tree-row="src/a.ts"]').trigger('click');
    await settle();
    expect(s.calls.gitDiff).toHaveBeenLastCalledWith(SOURCE, '', 'src/a.ts', 'parent', false, { revision: hash('a') });
    expect(view.get('[data-changes]').attributes('data-changes')).toBe('unified');
  });

  it('opens on the file it was asked for with, and asks before a place of secrets', async () => {
    const s = ready();
    const view = open(s, 'web/.env');
    await settle();
    expect(s.calls.gitCommit).toHaveBeenCalledWith(SOURCE, 'web', hash('a'));
    expect(s.calls.gitDiff).toHaveBeenLastCalledWith(SOURCE, 'web', '.env', 'parent', false, { revision: hash('a'), from: 'old.env' });
    expect(view.find('[data-changes]').exists()).toBe(false);
    await view.get('[data-commit-agree]').trigger('click');
    await settle();
    expect(s.calls.gitDiff).toHaveBeenLastCalledWith(SOURCE, 'web', '.env', 'parent', true, { revision: hash('a'), from: 'old.env' });
    expect(view.find('[data-changes]').exists()).toBe(true);
  });

  it('compares the file of now with a commit', async () => {
    const s = ready();
    compareWith(s, SOURCE, 'src/a.ts', { hash: hash('b'), from: 'src/b.ts' });
    const view = mount(FileView, { props: { session: s, file: { view: 'text', source: SOURCE, path: 'src/a.ts' }, images: images() }, global, attachTo: document.body });
    await settle();
    expect(s.calls.gitDiff).toHaveBeenLastCalledWith(SOURCE, '', 'src/a.ts', hash('b'), false, { from: 'src/b.ts' });
    expect(view.find('[data-changes]').exists()).toBe(true);
    expect((view.get('[data-git-base]').element as HTMLSelectElement).value).toBe(hash('b'));
  });
});
