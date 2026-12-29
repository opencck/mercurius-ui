import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGit } from '../../src/files/git.js';
import type { GitRepo, GitStatus } from '../../src/protocol/index.js';

const repo = (path: string, kind: GitRepo['kind'] = 'repository'): GitRepo => ({ path, kind, branch: 'master', head: 'abc' });
const status = (o: Partial<GitStatus> = {}): GitStatus => ({ branch: 'master', head: 'abc', upstream: '', ahead: 0, behind: 0, items: [], ignored: [], snapshots: [], more: false, staged: '', ...o });
const item = (path: string, index: GitStatus['items'][number]['index'], work: GitStatus['items'][number]['work'] = null) => ({ path, index, work, from: null });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function make(states: Record<string, GitStatus>, list = Object.keys(states).map(p => repo(p, p === 'lib' ? 'submodule' : 'repository'))) {
  const repos = vi.fn(() => Promise.resolve<{ items: GitRepo[]; off: boolean; make: boolean } | { error: string }>({ items: list, off: false, make: false }));
  const read = vi.fn((path: string) => Promise.resolve<GitStatus | { error: string }>(states[path]!));
  return { repos, read, git: createGit({ repos, status: read }) };
}

describe('git of a source on the screen', () => {
  it('tells the state of a file, of the folders above it and what is left out', async () => {
    const { git } = make({ '': status({ items: [item('src/a/App.php', 'modified', 'modified'), item('src/new.php', null, 'untracked'), item('b.md', 'added'), item('gone.txt', null, 'deleted'), item('lib', null, 'modified')], ignored: ['vendor/', 'x.log'] }), lib: status({ items: [item('c.go', 'conflict', 'conflict')] }) });
    git.use(() => true);
    await vi.advanceTimersByTimeAsync(10);
    expect(git.stateOf('src/a/App.php')).toMatchObject({ letter: 'M', tone: 'modified', staged: 'part' });
    expect(git.stateOf('src/new.php')).toMatchObject({ letter: 'U', tone: 'untracked', staged: null });
    expect(git.stateOf('b.md')).toMatchObject({ letter: 'A', staged: 'all' });
    expect(git.stateOf('lib/c.go')).toMatchObject({ letter: '!', tone: 'conflict' });
    expect(git.stateOf('README.md')).toBeUndefined();
    expect([git.folderTone('src'), git.folderTone('src/a'), git.folderTone('lib'), git.folderTone('docs')]).toEqual(['modified', 'modified', 'conflict', undefined]);
    expect([git.ignored('vendor/x/y.php'), git.ignored('x.log'), git.ignored('src/a')]).toEqual([true, true, false]);
    expect([git.repoOf('lib/c.go')?.path, git.repoOf('library')?.path]).toEqual(['lib', '']);
  });

  it('makes a tree of the changed files, a row for each repository inside', async () => {
    const { git } = make({ '': status({ items: [item('src/a/App.php', 'modified'), item('gone.txt', null, 'deleted'), item('lib', null, 'modified')] }), 'lib': status({ items: [item('x/c.go', null, 'modified')] }), 'clean': status() });
    git.use(() => true);
    await vi.advanceTimersByTimeAsync(10);
    const tree = git.changed();
    expect(tree.get('')!.entries.map(e => [e.name, e.kind, e.gone === true])).toEqual([['src', 'folder', false], ['gone.txt', 'file', true], ['lib', 'folder', false]]);
    expect(tree.get('src/a')!.entries.map(e => e.name)).toEqual(['App.php']);
    expect(tree.get('lib/x')!.entries.map(e => e.name)).toEqual(['c.go']);
    expect(tree.has('clean')).toBe(false);
  });

  it('reads only the repositories that are needed, one at a time, and rests between the passes', async () => {
    const { git, read, repos } = make({ '': status(), 'a': status(), 'b': status() });
    let wants = ['a'];
    git.use(r => wants.includes(r));
    await vi.advanceTimersByTimeAsync(10);
    expect(read.mock.calls.map(c => c[0])).toEqual(['a']);
    wants = ['a', 'b'];
    git.fill();
    await vi.advanceTimersByTimeAsync(10);
    expect(read.mock.calls.map(c => c[0])).toEqual(['a', 'b']);
    for (let i = 0; i < 5; i++) {
      git.refresh();
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(repos).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(repos).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenCalledTimes(4);
  });

  it('keeps what it knew when the server does not answer, and forgets a repository that is gone', async () => {
    const { git, repos } = make({ '': status({ items: [item('a', null, 'modified')] }) });
    git.use(() => true);
    await vi.advanceTimersByTimeAsync(10);
    repos.mockResolvedValueOnce({ error: 'no' });
    git.refresh();
    await vi.advanceTimersByTimeAsync(2000);
    expect(git.stateOf('a')?.letter).toBe('M');
    expect(git.error.value).toBe('no');
    repos.mockResolvedValueOnce({ items: [], off: true, make: true });
    git.refresh();
    await vi.advanceTimersByTimeAsync(2000);
    expect(git.stateOf('a')).toBeUndefined();
    expect([git.off.value, git.make.value, git.error.value]).toEqual([true, true, '']);
  });
});
