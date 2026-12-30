import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import FilesPanel from '../../src/files/FilesPanel.vue';
import HistoryPanel from '../../src/files/HistoryPanel.vue';
import { setLook } from '../../src/files/look.js';
import { decodeAccesses, decodeActed, decodeRemotes, type GitItem, type GitRemote, type GitStatus } from '../../src/protocol/index.js';
import { fakeSession } from '../chat/fake-session.js';

const HEAD = 'abcdef1234';
const PRINT = 'a'.repeat(64);
const item = (path: string, index: GitItem['index'], work: GitItem['work'] = null): GitItem => ({ path, index, work, from: null });
const status = (items: GitItem[]): GitStatus => ({ branch: 'master', head: HEAD, upstream: 'work/master', ahead: 1, behind: 0, items, ignored: [], snapshots: [], more: false, staged: PRINT });
const remote = (name: string, url: string, more: Partial<GitRemote> = {}): GitRemote => ({ name, url, usable: true, access: null, ...more });
const el = (s: string): HTMLElement => document.querySelector<HTMLElement>(s)!;
const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    await flushPromises();
  }
};

async function panel(states: Record<string, GitStatus>, o: { act?: boolean; source?: string; remotes?: GitRemote[] | null } = {}) {
  const s = fakeSession({});
  const main = s.state.value.agents.main!;
  s.state.value = { ...s.state.value, agents: { ...s.state.value.agents, main: { ...main, connection: 'online', features: [...main.features, 'explorer', 'explorer.git', 'explorer.act'] } } };
  const source = o.source ?? 'sandbox:project:3';
  s.calls.explorerSources.mockResolvedValue([{ id: source, kind: source.startsWith('machine') ? 'machine' : 'sandbox', online: true, name: 'one' }]);
  s.calls.gitRepos.mockResolvedValue({ items: Object.keys(states).map(path => ({ path, kind: 'repository' as const, branch: 'master', head: HEAD })), off: false, make: false, act: o.act ?? true });
  s.calls.gitStatus.mockImplementation((_s: string, repo: string) => Promise.resolve(states[repo]!));
  s.calls.gitRemotes.mockResolvedValue(o.remotes === null ? { error: 'no link' } : { items: o.remotes ?? [remote('work', 'https://example.org/w.git')], own: true });
  const view = mount(FilesPanel, { props: { session: s, context: 'project:3' }, global: { plugins: [ui] }, attachTo: document.body });
  await settle();
  return { s, view, source };
}

beforeEach(() => {
  localStorage.clear();
  setLook({ changed: true, split: false });
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('deeds of git in the panel of files', () => {
  it('shows none of them to one who may not change the files', async () => {
    const { view } = await panel({ '': status([item('a.md', 'modified')]) }, { act: false });
    expect(view.find('[data-git-acts]').exists()).toBe(false);
    expect(view.find('[data-git-put]').exists()).toBe(false);
  });

  it('puts a file into the index of the repository it lies in, and takes it out', async () => {
    const { s, view, source } = await panel({ '': status([item('a.md', 'modified')]), 'libs/one': status([item('src/x.go', null, 'untracked')]) });
    await view.get('[data-tree-row="libs/one/src/x.go"] [data-git-put]').trigger('click');
    await settle();
    expect(s.calls.gitAct).toHaveBeenLastCalledWith(source, 'libs/one', 'stage', { paths: ['src/x.go'] });
    await view.get('[data-tree-row="a.md"] [data-git-put]').trigger('click');
    await settle();
    expect(s.calls.gitAct).toHaveBeenLastCalledWith(source, '', 'unstage', { paths: ['a.md'] });
    expect(view.emitted('open')).toBeUndefined();
    const outer = await panel({ '': status([item('libs/one', null, 'modified')]), 'libs/one': status([item('x.go', null, 'modified')]) });
    await outer.view.get('[data-tree-row="libs/one"] [data-git-put]').trigger('click');
    await settle();
    expect(outer.s.calls.gitAct.mock.calls).toEqual([[outer.source, '', 'stage', { paths: ['libs/one'] }]]);
  });

  it('asks before a place of secrets goes into the index, and tells what was left out', async () => {
    const { s, view, source } = await panel({ '': status([item('.env', null, 'modified')]) });
    s.calls.gitAct.mockResolvedValueOnce({ state: 'asks', text: '', skipped: ['.env'] });
    await view.get('[data-git-put]').trigger('click');
    await settle();
    expect(document.body.textContent).toContain('Secrets may be kept in “.env”');
    el('[data-confirm-ok]').click();
    await settle();
    expect(s.calls.gitAct).toHaveBeenLastCalledWith(source, '', 'stage', { paths: ['.env'], agreed: true });
    s.calls.gitAct.mockResolvedValueOnce({ state: 'done', text: '', skipped: ['.env'] });
    await view.get('[data-git-stage-all]').trigger('click');
    await settle();
    expect(s.calls.gitAct).toHaveBeenLastCalledWith(source, '', 'stage', {});
    expect(view.get('[data-git-note]').text()).toContain('.env');
  });

  it('commits what is in the index after the person saw the author and the branch', async () => {
    const { s, view, source } = await panel({ '': status([item('a.md', 'modified'), item('b.md', null, 'modified')]) });
    await view.get('[data-git-message]').setValue('fix: a');
    await view.get('[data-git-acts] form').trigger('submit');
    await settle();
    // nobody said whose name stands in the commit: that is asked first
    expect(s.calls.gitAct).not.toHaveBeenCalled();
    const [name, mail] = [el('[data-git-author-name] input, input[data-git-author-name]'), el('[data-git-author-mail] input, input[data-git-author-mail]')] as HTMLInputElement[];
    name!.value = 'Ann';
    name!.dispatchEvent(new Event('input'));
    mail!.value = 'ann@example.org';
    mail!.dispatchEvent(new Event('input'));
    s.calls.gitAuthor.mockResolvedValue({ name: 'Ann', mail: 'ann@example.org' });
    el('[data-git-author-save]').click();
    await settle();
    expect(s.calls.gitAuthor).toHaveBeenCalledWith({ name: 'Ann', mail: 'ann@example.org' });
    expect(document.body.textContent).toContain('Files in the commit: 1. Repository: /, branch: master. Author: Ann <ann@example.org>.');
    el('[data-confirm-ok]').click();
    await settle();
    expect(s.calls.gitAct).toHaveBeenLastCalledWith(source, '', 'commit', { message: 'fix: a', head: HEAD, branch: 'master', staged: PRINT, agreed: true });
    expect((view.get('[data-git-message]').element as HTMLTextAreaElement).value).toBe('');
  });

  it('keeps the message and the question when the commit did not work out', async () => {
    const { s, view } = await panel({ '': status([item('a.md', 'modified')]) }, { source: 'machine:7:project:3' });
    await view.get('[data-git-message]').setValue('fix: b');
    await view.get('[data-git-acts] form').trigger('submit');
    await settle();
    expect(s.calls.gitAuthor).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('by the git settings of the machine');
    s.calls.gitAct.mockResolvedValueOnce({ state: 'failed', text: 'hook says no', skipped: [] });
    el('[data-confirm-ok]').click();
    await settle();
    expect(el('[data-confirm-error]').textContent).toContain('hook says no');
    expect((view.get('[data-git-message]').element as HTMLTextAreaElement).value).toBe('fix: b');
  });

  it('pushes the commit on screen to the address on screen', async () => {
    const { s, view, source } = await panel({ '': status([]) });
    s.calls.gitRemotes.mockResolvedValue({ own: false, items: [remote('origin', 'https://example.org/o.git'), remote('work', 'https://example.org/w.git'), remote('odd', 'file:///x', { usable: false })] });
    (view.vm as unknown as { act: (id: string) => void }).act('push');
    await settle();
    expect(s.calls.gitAct).not.toHaveBeenCalled();
    // the one the branch follows is first; an address the app does not go to is not offered
    expect(el('[data-git-push-url]').textContent).toBe('https://example.org/w.git');
    expect([...document.querySelectorAll('[data-git-push-to] option')].map(o => o.textContent)).toEqual(['work', 'origin']);
    el('[data-confirm-ok]').click();
    await settle();
    expect(s.calls.gitAct).toHaveBeenLastCalledWith(source, '', 'push', { name: 'work', url: 'https://example.org/w.git', branch: 'master', head: HEAD, agreed: true });
  });

  it('dims the exchange while there is no remote repository, says why, and leaves the way to add one', async () => {
    const { s, view } = await panel({ '': status([]) }, { remotes: [] });
    const sign = (id: string) => view.get(`[data-git-do="${id}"]`);
    expect(['fetch', 'pull', 'push', 'remotes'].map(id => sign(id).attributes('aria-disabled'))).toEqual(['true', 'true', 'true', undefined]);
    expect(sign('push').attributes('title')).toBe('Push. First add a remote repository');
    expect(sign('push').text(), 'there is nowhere the commits wait to go').toBe('');
    await sign('fetch').trigger('click');
    await settle();
    expect(s.calls.gitAct).not.toHaveBeenCalled();
    expect(document.querySelector('[data-git-remotes]')).toBeNull();
    await sign('remotes').trigger('click');
    await settle();
    s.calls.gitRemotes.mockResolvedValue({ items: [remote('origin', 'https://example.org/o.git')], own: true });
    [...document.querySelectorAll<HTMLElement>('[role=dialog] button')].find(b => b.textContent?.trim() === 'Close')!.click();
    await settle();
    expect(sign('fetch').attributes('aria-disabled')).toBeUndefined();
    const unknown = await panel({ '': status([]) }, { remotes: null });
    expect(unknown.view.get('[data-git-do="fetch"]').attributes('aria-disabled')).toBeUndefined();
  });

  it('has the exchange with remote repositories in sight, not in a menu alone', async () => {
    const { s, view } = await panel({ '': status([]) });
    // signs alone in the line of the branch: what each does is told when it is pointed at, what waits is a number
    const signs = view.findAll('[data-git-bar] [data-git-do]');
    expect(signs.map(b => b.text())).toEqual(['', '', '1', '']);
    expect(signs.map(b => b.attributes('title'))).toEqual(['Fetch', 'Pull', 'Push: 1', 'Remote repositories']);
    expect(signs.map(b => b.attributes('aria-label'))).toEqual(signs.map(b => b.attributes('title')));
    expect(view.get('[data-git-bar]').text(), 'the number stands at the sign alone').not.toContain('↑');
    s.calls.gitRemotes.mockResolvedValue({ items: [remote('work', 'https://example.org/w.git')], own: true });
    await view.get('[data-git-do="fetch"]').trigger('click');
    await settle();
    expect(s.calls.gitAct).toHaveBeenLastCalledWith('sandbox:project:3', '', 'fetch', { name: 'work', url: 'https://example.org/w.git' });
    const log = mount(HistoryPanel, { props: { session: s, context: 'project:3' }, global: { plugins: [ui] }, attachTo: document.body });
    await settle();
    await log.get('[data-git-do="pull"]').trigger('click');
    await settle();
    expect(s.calls.gitAct).toHaveBeenLastCalledWith('sandbox:project:3', '', 'pull', { name: 'work', url: 'https://example.org/w.git' });
    expect((await panel({ '': status([]) }, { act: false })).view.find('[data-git-do]').exists()).toBe(false);
  });

  it('opens the remote repositories where there is nowhere to go, and chooses the access by its name', async () => {
    const { s, view, source } = await panel({ '': status([]) }, { remotes: [] });
    (view.vm as unknown as { act: (id: string) => void }).act('fetch');
    await settle();
    expect(document.body.textContent).toContain('There are no remote repositories yet');
    s.calls.gitRemotes.mockResolvedValue({ own: false, items: [remote('origin', 'https://example.org/o.git')] });
    s.calls.gitAccesses.mockResolvedValue({ secrets: ['github'], keys: ['deploy'] });
    el('[data-git-remote-add]').click();
    await settle();
    const url = el('[data-git-remote-url] input, input[data-git-remote-url]') as HTMLInputElement;
    url.value = 'https://example.org/o.git';
    url.dispatchEvent(new Event('input'));
    await settle();
    url.form!.requestSubmit();
    await settle();
    expect(s.calls.gitAct).toHaveBeenLastCalledWith(source, '', 'remote.set', { name: 'origin', url: 'https://example.org/o.git' });
    const access = el('[data-git-access]') as HTMLSelectElement;
    expect([...access.options].map(o => o.value)).toEqual(['', 'github']);
    access.value = 'github';
    access.dispatchEvent(new Event('change'));
    await settle();
    expect(s.calls.gitAccess).toHaveBeenLastCalledWith(source, 'https://example.org/o.git', 'secret', 'github', '');
    // the first press only asks
    el('[data-git-remote-drop]').click();
    await settle();
    expect(s.calls.gitAct).toHaveBeenCalledTimes(1);
    el('[data-git-remote-drop]').click();
    await settle();
    expect(s.calls.gitAct).toHaveBeenLastCalledWith(source, '', 'remote.drop', { name: 'origin', agreed: true });
  });

  it('reads the answers of an agent with care', () => {
    expect(decodeActed({ state: 'exploded', text: 5, skipped: ['a', '../b', 7] })).toEqual({ state: 'failed', text: '', skipped: ['a'] });
    expect(decodeRemotes({ items: [{ name: 'o', url: 'u', usable: 1, access: { kind: 'password', name: 'x' } }, 5], own: 1 })).toEqual({ own: false, items: [{ name: 'o', url: 'u', usable: false, access: null }] });
    expect(decodeAccesses({ secrets: ['a', 5], keys: null })).toEqual({ secrets: ['a'], keys: [] });
    expect(decodeActed(null)).toBeNull();
  });
});
