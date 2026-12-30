import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createImages } from '../../src/app/images.js';
import FilesPanel from '../../src/files/FilesPanel.vue';
import FileView from '../../src/files/FileView.vue';
import { setLook } from '../../src/files/look.js';
import { useLang } from '../../src/i18n.js';
import type { GitItem, GitRepo, GitStatus } from '../../src/protocol/index.js';
import { fakeSession } from '../chat/fake-session.js';

const global = { plugins: [ui] };
const CONTEXT = 'project:3';
const SOURCE = 'sandbox:project:3';
const PATCH = '@@ -1,2 +1,2 @@\n-old\n+hello\n same\n';
const status = (items: GitItem[], more: Partial<GitStatus> = {}): GitStatus => ({ branch: 'master', head: 'abcdef1234', upstream: '', ahead: 0, behind: 0, items, ignored: [], snapshots: [], more: false, staged: '', ...more });
const item = (path: string, index: GitItem['index'], work: GitItem['work'] = null): GitItem => ({ path, index, work, from: null });
const images = (body = 'hello\nsame\n') => createImages(() => Promise.resolve('/x'), () => Promise.resolve<Blob | null>(new Blob([body], { type: 'text/plain' })));

/** a session whose source has repositories; without any — one without the feature */
function session(states: Record<string, GitStatus>, kinds: Record<string, GitRepo['kind']> = {}, o: { off?: boolean; make?: boolean } = {}) {
  const s = fakeSession({});
  const main = s.state.value.agents.main!;
  s.state.value = { ...s.state.value, agents: { ...s.state.value.agents, main: { ...main, features: [...main.features, 'explorer', 'explorer.git'] } } };
  s.calls.gitRepos.mockImplementation(() => Promise.resolve({ items: Object.keys(states).map(path => ({ path, kind: kinds[path] ?? 'repository', branch: 'master', head: 'abc' })), off: o.off ?? false, make: o.make ?? false }));
  s.calls.gitStatus.mockImplementation((_s: string, repo: string) => Promise.resolve(states[repo]!));
  s.calls.gitDiff.mockImplementation((_s: string, _r: string, path: string, _b: string, consent = false) => Promise.resolve(path === '.env' && !consent
    ? { consent: true, state: 'same' as const, patch: '', binary: false, cut: false } : { consent: false, state: 'modified' as const, patch: PATCH, binary: false, cut: false }));
  return s;
}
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
  useLang('en');
  document.body.innerHTML = '';
});

describe('git in the panel of files', () => {
  it('says nothing of git where there is no repository, and offers to make one', async () => {
    const s = session({}, {}, { make: true });
    const view = mount(FilesPanel, { props: { session: s, context: CONTEXT }, global, attachTo: document.body });
    await settle();
    expect(view.find('[data-files-mode]').exists()).toBe(false);
    await view.get('[data-git-create]').trigger('click');
    expect(s.calls.gitCreate).toHaveBeenCalledWith(SOURCE);
    const without = mount(FilesPanel, { props: { session: fakeSession({}), context: CONTEXT }, global });
    await settle();
    expect(without.find('[data-git-bar]').exists()).toBe(false);
  });

  it('marks the rows, and shows the changed files alone with the one that is gone', async () => {
    const s = session({ '': status([item('src/App.php', null, 'modified'), item('gone.txt', 'deleted'), item('a.md', 'added', 'modified')]), 'libs/one': status([item('x.go', null, 'untracked')]) });
    const view = mount(FilesPanel, { props: { session: s, context: CONTEXT }, global, attachTo: document.body });
    await settle();
    expect(view.get('[data-tree-row="a.md"] [data-git-state]').attributes('data-git-state')).toBe('added');
    expect(view.get('[data-tree-row="a.md"] [data-git-staged]').attributes('data-git-staged')).toBe('part');
    expect(view.get('[data-tree-row="src"] .m-tree-name').classes()).toContain('m-git-modified');
    expect(view.find('[data-tree-row="gone.txt"]').exists()).toBe(false);
    expect(view.get('[data-git-bar]').text()).toContain('master');
    expect(view.get('[data-git-count]').text()).toBe('3');
    expect(view.get('[data-git-count]').attributes('title')).toContain('changed: 3');
    expect(s.calls.gitStatus).toHaveBeenCalledTimes(1);

    await view.get('[data-files-mode="changed"]').trigger('click');
    await settle();
    expect(s.calls.gitStatus).toHaveBeenCalledWith(SOURCE, 'libs/one');
    expect(view.findAll('[data-tree-row]').map(r => r.attributes('data-tree-row'))).toEqual(['libs/one', 'libs/one/x.go', 'src', 'src/App.php', 'a.md', 'gone.txt']);
    await view.get('[data-tree-row="gone.txt"]').trigger('click');
    expect(view.emitted('open')).toEqual([[`file:text:${SOURCE}:/gone.txt`, 'preview']]);
    await view.get('[data-tree-row="src"]').trigger('click');
    expect(view.find('[data-tree-row="src/App.php"]').exists()).toBe(false);
  });

  it('asks before a repository goes, and once more when it holds commits', async () => {
    const s = session({ '': status([]) }, { '': 'created' }, { make: true });
    s.calls.gitDrop.mockImplementation((_s: string, agreed = false) => Promise.resolve(agreed ? { state: 'done' as const, commits: 0, remotes: 0 } : { state: 'asks' as const, commits: 4, remotes: 1 }));
    const view = mount(FilesPanel, { props: { session: s, context: CONTEXT }, global, attachTo: document.body });
    await settle();
    (view.vm as unknown as { askDrop: () => void }).askDrop();
    await settle();
    expect(s.calls.gitDrop).not.toHaveBeenCalled();
    document.querySelector<HTMLElement>('[data-confirm-ok]')!.click();
    await settle();
    expect(s.calls.gitDrop.mock.calls).toEqual([[SOURCE, false]]);
    expect(document.body.textContent).toContain('commits — 4');
    // another source: the question was not of it
    await view.setProps({ context: 'member:1' });
    await settle();
    expect(document.querySelector('[data-confirm-ok]')).toBe(null);
    await view.setProps({ context: CONTEXT });
    await settle();
    (view.vm as unknown as { askDrop: () => void }).askDrop();
    await settle();
    document.querySelector<HTMLElement>('[data-confirm-ok]')!.click();
    await settle();
    document.querySelector<HTMLElement>('[data-confirm-ok]')!.click();
    await settle();
    expect(s.calls.gitDrop.mock.calls.at(-1)).toEqual([SOURCE, true]);
  });
});

describe('git in the tab of a file', () => {
  const file = (path: string) => ({ view: 'text' as const, source: SOURCE, path });
  const open = (s: ReturnType<typeof session>, path: string, body?: string) => mount(FileView, { props: { session: s, file: file(path), images: images(body) }, global, attachTo: document.body });

  it('opens a changed file with its changes against the last commit, and an unchanged one as it is', async () => {
    const s = session({ '': status([item('a.md', null, 'modified')]) });
    const view = open(s, 'a.md');
    await settle();
    expect(view.get('[data-changes]').attributes('data-changes')).toBe('unified');
    expect(s.calls.gitDiff).toHaveBeenLastCalledWith(SOURCE, '', 'a.md', 'head', false);
    await view.get('[data-git-view="file"]').trigger('click');
    expect(view.find('[data-changes]').exists()).toBe(false);
    await view.setProps({ file: file('b.md') });
    await settle();
    expect(view.find('[data-changes]').exists()).toBe(false);
    expect(view.find('[data-git-view]').exists()).toBe(false);
  });

  it('compares with the index and with a snapshot', async () => {
    const s = session({ '': status([item('a.md', 'modified', 'modified')], { snapshots: [{ id: 7, at: 1_700_000_000, reason: 'before a turn' }] }) });
    const view = open(s, 'a.md');
    await settle();
    expect(view.findAll('[data-git-base] option').map(o => o.attributes('value'))).toEqual(['head', 'index', 'staged', '7']);
    await view.get('[data-git-base]').setValue('7');
    await settle();
    expect(s.calls.gitDiff).toHaveBeenLastCalledWith(SOURCE, '', 'a.md', '7', false);
  });

  it('draws the changed places alone when they do not fit the text, and never over it', async () => {
    const view = open(session({ '': status([item('a.md', null, 'modified')]) }), 'a.md', 'quite\nanother\n');
    await settle();
    expect(view.get('[data-changes]').attributes('data-changes')).toBe('pieces');
  });

  it('shows a file that is gone as it was', async () => {
    const s = session({ '': status([item('a.md', null, 'deleted')]) });
    s.calls.explorerRead.mockImplementation(() => Promise.resolve({ error: 'no such file' }));
    s.calls.gitDiff.mockImplementation(() => Promise.resolve({ consent: false, state: 'deleted' as const, patch: '@@ -1,2 +0,0 @@\n-one\n-two\n', binary: false, cut: false }));
    const view = open(s, 'a.md');
    await settle();
    expect(view.get('[data-changes]').attributes('data-changes')).toBe('unified');
    expect(view.text()).not.toContain('no such file');
  });

  it('does not ask for the changes of a place of secrets before the word of the person', async () => {
    const s = session({ '': status([item('.env', null, 'modified')]) });
    const view = open(s, '.env');
    await settle();
    expect(view.attributes('data-file-shown')).toBe('ask');
    expect(s.calls.gitDiff).not.toHaveBeenCalled();
    await view.get('[data-file-agree]').trigger('click');
    await settle();
    expect(s.calls.gitDiff).toHaveBeenLastCalledWith(SOURCE, '', '.env', 'head', true);
  });

  it('reads git again by itself when the files of the context changed', async () => {
    const s = session({ '': status([item('a.md', null, 'modified')]) });
    open(s, 'a.md');
    await settle();
    vi.useFakeTimers();
    const main = s.state.value.agents.main!;
    s.state.value = { ...s.state.value, agents: { ...s.state.value.agents, main: { ...main, panels: { ...main.panels, ['files:' + CONTEXT]: 1 } } } };
    await vi.advanceTimersByTimeAsync(4000);
    vi.useRealTimers();
    expect(s.calls.gitStatus).toHaveBeenCalledTimes(2);
  });

  it('says so when the change is no text', async () => {
    const s = session({ '': status([item('a.md', null, 'modified')]) });
    s.calls.gitDiff.mockImplementation(() => Promise.resolve({ consent: false, state: 'modified' as const, patch: '', binary: true, cut: false }));
    const view = open(s, 'a.md');
    await settle();
    expect(view.get('[data-git-note]').text()).toContain('not a text');
  });
});
