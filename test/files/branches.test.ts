import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it } from 'vitest';
import { createImages } from '../../src/app/images.js';
import { asidesOf, commitAt } from '../../src/files/authors.js';
import CommitView from '../../src/files/CommitView.vue';
import FileView from '../../src/files/FileView.vue';
import { createHistory } from '../../src/files/history.js';
import HistoryPanel from '../../src/files/HistoryPanel.vue';
import { lanesOf } from '../../src/files/lanes.js';
import { filePaneOf, paneOfFile } from '../../src/panes/panes.js';
import { decodeBlame, decodeBranches, decodeCompare, type GitBranch, type GitCommitRow } from '../../src/protocol/index.js';
import { fakeSession } from '../chat/fake-session.js';

const global = { plugins: [ui] };
const SOURCE = 'sandbox:project:3';
const hash = (c: string): string => c.repeat(40);
const row = (c: string, parents: string[] = []): GitCommitRow => ({ hash: hash(c), parents: parents.map(hash), author: 'Ann', mail: 'a@x', at: 1_700_000_000, refs: [], subject: 'commit ' + c, path: null });
const branch = (kind: GitBranch['kind'], name: string, c: string, head = false): GitBranch => ({ kind, name, hash: hash(c), at: 1, subject: 's', head });
const settle = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) {
    await new Promise(r => setTimeout(r, 0));
    await flushPromises();
  }
};
afterEach(() => {
  document.body.innerHTML = '';
});

function session(can = true) {
  const s = fakeSession({});
  const main = s.state.value.agents.main!;
  s.state.value = { ...s.state.value, agents: { ...s.state.value.agents, main: { ...main, features: [...main.features, 'explorer', 'explorer.git', 'explorer.history', 'explorer.branches'] } } };
  s.calls.gitRepos.mockImplementation(() => Promise.resolve({ items: [{ path: '', kind: 'repository' as const, branch: 'main', head: 'abc' }], off: false, make: false, branches: can }));
  s.calls.gitStatus.mockImplementation(() => Promise.resolve({ branch: 'main', head: hash('a'), upstream: '', ahead: 0, behind: 0, items: [], ignored: [], snapshots: [], more: false, staged: '' }));
  s.calls.gitLog.mockImplementation((_s, _r, o) => Promise.resolve({ from: o.from === '' ? hash('a') : o.from, more: false, late: false, items: [row('a', ['b', 'c']), row('c', ['d']), row('b', ['d']), row('d')] }));
  s.calls.gitBranches.mockImplementation(() => Promise.resolve({ items: [branch('branch', 'main', 'a', true), branch('branch', '<b>side</b>', 'c'), branch('remote', 'origin/main', 'b'), branch('tag', 'v1', 'd')], more: false }));
  s.calls.gitCompare.mockImplementation(() => Promise.resolve({ base: hash('d'), ahead: 2, behind: 1, more: false, files: [{ path: 'x.ts', state: 'modified' as const, from: null, added: 1, removed: 1 }, { path: 'y.ts', state: 'added' as const, from: null, added: 1, removed: 0 }] }));
  return s;
}

describe('what the server tells of branches', () => {
  it('is checked field by field', () => {
    expect(decodeBranches({ items: [branch('branch', 'a', 'a'), { ...branch('branch', 'b', 'a'), hash: 'main' }, { ...branch('tag', 'c', 'a'), kind: 'x' }], more: true })).toEqual({ more: true, items: [branch('branch', 'a', 'a')] });
    expect(decodeCompare({ base: null, ahead: null, behind: 'x', files: [{ path: '../a', state: 'modified' }] })).toEqual({ base: null, ahead: null, behind: null, files: [], more: false });
    expect(decodeCompare({ base: 'main', files: [] })).toBeNull();
    const commit = { hash: hash('a'), author: 'A', mail: 'm', at: 5, subject: 's' };
    expect(decodeBlame({ consent: false, commits: [commit], lines: [[1, 2, 0], [3, 1, -1], [4, 1, 7], [0, 1, 0], 'x'] })?.lines).toEqual([[1, 2, 0], [3, 1, -1]]);
    expect(decodeBlame({ consent: false, commits: [{ ...commit, hash: 'x' }, commit], lines: [[1, 1, 1]] })).toBeNull();
    expect(decodeBlame({ consent: true })?.consent).toBe(true);
  });

  it('has a pane of its own', () => {
    const pane = { view: 'compare' as const, from: hash('a'), to: hash('b'), source: SOURCE, path: '' };
    expect(filePaneOf(paneOfFile(pane))).toEqual(pane);
    expect(filePaneOf(`file:compare.${hash('a')}:${SOURCE}:/`)).toBeNull();
    expect(filePaneOf(`file:compare.${hash('a')}.main:${SOURCE}:/`)).toBeNull();
  });
});

describe('the lines of branches', () => {
  it('part at a merge and come together at the common parent', () => {
    const { rows, width } = lanesOf([row('a', ['b', 'c']), row('c', ['d']), row('b', ['d']), row('d')]);
    expect(width).toBe(2);
    expect(rows).toEqual([
      { at: 0, into: [], past: [], out: [0, 1] }, { at: 1, into: [1], past: [0], out: [1] },
      { at: 0, into: [0], past: [1], out: [1] }, { at: 1, into: [1], past: [], out: [] },
    ]);
  });
  it('wait for no parent that stands above, and are drawn in so many columns', () => {
    expect(lanesOf([row('b'), row('a', ['b'])]).rows[1]!.out).toEqual([]);
    expect(lanesOf(Array.from({ length: 30 }, (_, i) => ({ hash: 'h' + i, parents: ['p' + i] }))).width).toBe(12);
  });
});

describe('the list of commits of several branches', () => {
  it('shows a commit once when the pages moved', async () => {
    const asked: number[] = [];
    const h = createHistory((o) => {
      asked.push(o.skip);
      return Promise.resolve({ from: hash('a'), more: o.skip < 4, late: false, items: o.skip === 0 ? [row('a'), row('b')] : [row('b'), row('c')] });
    });
    await h.start('', 'text', { from: '', all: true });
    await h.next();
    await h.next();
    expect(h.items.value.map(i => i.subject)).toEqual(['commit a', 'commit b', 'commit c']);
    expect(asked).toEqual([0, 2, 4]);
  });

  it('goes down from the branch chosen, or from all of them', async () => {
    const s = session();
    const view = mount(HistoryPanel, { props: { session: s, context: 'project:3' }, global, attachTo: document.body });
    await settle();
    expect(view.findAll('[data-lane]').map(l => l.attributes('data-lane'))).toEqual(['0', '1', '0', '1']);
    expect(view.get('[data-history-branch]').text()).toContain('<b>side</b>');
    await view.get('[data-history-branch]').setValue('branch:<b>side</b>');
    await settle();
    expect(s.calls.gitLog.mock.calls.at(-1)![2]).toMatchObject({ from: hash('c') });
    expect(view.find('[data-history-fresh]').exists()).toBe(false);
    await view.get('[data-history-branch]').setValue('*');
    await settle();
    expect(s.calls.gitLog.mock.calls.at(-1)![2]).toMatchObject({ from: '', all: true });
    expect(view.find('[data-history-against]').exists()).toBe(false);
  });

  it('compares two and opens what changed', async () => {
    const s = session();
    const view = mount(HistoryPanel, { props: { session: s, context: 'project:3' }, global, attachTo: document.body });
    await settle();
    await view.get('[data-history-against]').setValue('remote:origin/main');
    await settle();
    expect(s.calls.gitLog.mock.calls.at(-1)![2]).toMatchObject({ from: '', without: hash('b') });
    expect(s.calls.gitCompare).toHaveBeenLastCalledWith(SOURCE, '', hash('b'), hash('a'));
    expect(view.get('[data-history-compared]').text()).toContain('2 ahead, 1 behind');
    await view.get('[data-history-changed]').trigger('click');
    const pane = `file:compare.${hash('b')}.${hash('a')}:${SOURCE}:/`;
    expect(view.emitted('open')).toEqual([[pane, 'stay']]);

    const tab = mount(CommitView, { props: { session: s, file: filePaneOf(pane) as { view: 'compare'; from: string; to: string; source: string; path: string } }, global, attachTo: document.body });
    await settle();
    expect(tab.get('[data-commit-compared]').text()).toContain('2 ahead');
    await tab.get('[data-tree-row="x.ts"]').trigger('click');
    await settle();
    expect(s.calls.gitDiff).toHaveBeenLastCalledWith(SOURCE, '', 'x.ts', hash('d'), false, { revision: hash('a') });
  });

  it('offers no branches where they cannot be asked for', async () => {
    const s = session(false);
    const view = mount(HistoryPanel, { props: { session: s, context: 'project:3' }, global, attachTo: document.body });
    await settle();
    expect(s.calls.gitBranches).not.toHaveBeenCalled();
    expect(view.find('[data-history-branch]').exists()).toBe(false);
  });
});

describe('the authors of lines', () => {
  const blame = { consent: false, late: false, commits: [{ hash: hash('b'), author: 'Ann', mail: 'a@x', at: 1_700_000_000, subject: 'why' }], lines: [[1, 1, 0], [2, 1, -1]] as [number, number, number][] };
  it('stand at the first line of a run', () => {
    expect([...asidesOf(blame).keys()]).toEqual([0, 1]);
    expect(asidesOf(blame).get(0)).toMatchObject({ press: true });
    expect([commitAt(blame, 0), commitAt(blame, 1), commitAt(blame, 5)]).toEqual([hash('b'), null, null]);
  });

  it('are shown when asked for, and lead to the commit', async () => {
    const s = session();
    s.calls.gitBlame.mockImplementation(() => Promise.resolve(blame));
    s.calls.explorerRead.mockImplementation((_s: string, path: string) => Promise.resolve({ path, size: 8, modified: 1, kind: 'text' as const, secret: false, consent: false, file: path, url: '/f' }));
    const images = createImages(() => Promise.resolve('/x'), () => Promise.resolve<Blob | null>(new Blob(['one\ntwo\n'], { type: 'text/plain' })));
    const view = mount(FileView, { props: { session: s, file: { view: 'text', source: SOURCE, path: 'a.ts' }, images }, global, attachTo: document.body });
    await settle();
    expect(s.calls.gitBlame).not.toHaveBeenCalled();
    await view.get('[data-file-authors]').trigger('click');
    await settle();
    expect(s.calls.gitBlame).toHaveBeenCalledWith(SOURCE, '', 'a.ts', false);
    await view.get('[data-me-aside="0"]').trigger('click');
    expect(view.emitted('open')!.at(-1)).toEqual([`file:commit.${hash('b')}:${SOURCE}:/a.ts`, 'stay']);
    await view.get('[data-file-authors]').trigger('click');
    await settle();
    expect(view.find('.me-aside').exists()).toBe(false);
  });
});
