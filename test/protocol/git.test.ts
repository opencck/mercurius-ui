import { describe, expect, it } from 'vitest';
import { goesInOne, mayBeWritten, partsOf } from '../../src/protocol/explorer.js';
import { decodeGitDeed, decodeGitDiff, decodeRepos, decodeStatus, decodeLog } from '../../src/protocol/index.js';

describe('a long text on its way to a file', () => {
  it('goes by parts that are messages each, and no character is cut', () => {
    const text = 'a' + '😀'.repeat(200_000) + '\u0001'.repeat(300_000);
    const parts = partsOf(text);
    expect(parts.join('')).toBe(text);
    for (const p of parts) {
      expect(p).not.toMatch(/[\ud800-\udbff]$|^[\udc00-\udfff]/);
      expect(JSON.stringify(p).length).toBeLessThan(900_000);
    }
    expect(partsOf('')).toEqual([]);
    expect([goesInOne('a'.repeat(512 * 1024)), goesInOne('a'.repeat(512 * 1024 + 1)), goesInOne('\u0001'.repeat(200_000))]).toEqual([true, false, false]);
    expect([mayBeWritten('a'.repeat(600_000), false), mayBeWritten('a'.repeat(600_000), true), mayBeWritten('a'.repeat(10 * 1024 * 1024 + 1), true)]).toEqual([false, true, false]);
  });
});

describe('git of a source from the server', () => {
  it('keeps the repositories that are what they should be', () => {
    expect(decodeRepos({ off: false, make: true, items: [
      { path: '', kind: 'created', branch: 'master', head: 'abc' }, { path: '../x', kind: 'repository', branch: '', head: '' }, { path: 'a/b', kind: 'other', branch: '', head: '' },
      { path: 'lib', kind: 'submodule', branch: 5, head: null },
    ] })).toEqual({ off: false, make: true, act: false, branches: false, items: [{ path: '', kind: 'created', branch: 'master', head: 'abc' }, { path: 'lib', kind: 'submodule', branch: '', head: '' }] });
    expect(decodeRepos({ items: 'x' })).toBeNull();
  });

  it('takes only known states and paths inside', () => {
    const got = decodeStatus({ branch: 'm', head: 'h', upstream: '', ahead: 2, behind: -1, more: true, items: [
      { path: 'a.php', index: 'modified', work: null }, { path: '/etc/passwd', index: null, work: 'modified' }, { path: 'b', index: '__proto__', work: null },
      { path: 'new/', index: null, work: 'untracked' }, { path: 'c', index: 'renamed', work: null, from: 'old' },
    ], ignored: ['vendor/', '../up', 'x.log'], snapshots: [{ id: 3, at: 1700000000, reason: 'before' }, { id: -1, at: 0, reason: '' }] });
    expect(got).toEqual({ branch: 'm', head: 'h', upstream: '', ahead: 2, behind: 0, more: true, staged: '', items: [
      { path: 'a.php', index: 'modified', work: null, from: null }, { path: 'new/', index: null, work: 'untracked', from: null }, { path: 'c', index: 'renamed', work: null, from: 'old' },
    ], ignored: ['vendor/', 'x.log'], snapshots: [{ id: 3, at: 1700000000, reason: 'before' }] });
  });

  it('reads the changes of a file, and that they wait for consent', () => {
    expect(decodeGitDiff({ path: '.env', base: 'head', consent: true })).toEqual({ consent: true, state: 'same', patch: '', binary: false, cut: false });
    expect(decodeGitDiff({ consent: false, state: 'modified', patch: '@@ -1 +1 @@', binary: false, cut: false })?.patch).toBe('@@ -1 +1 @@');
    expect(decodeGitDiff({ consent: false, state: 'odd', patch: '' })).toBeNull();
  });

  it('leaves out the mark that only names the main branch of a remote repository', () => {
    const hash = 'a'.repeat(40);
    const refs = [{ kind: 'remote', name: 'origin/HEAD' }, { kind: 'remote', name: 'origin/main' }, { kind: 'branch', name: 'x/HEAD' }, { kind: 'stash', name: 'x' }];
    expect(decodeLog({ from: '', items: [{ hash, refs }], more: false })?.items[0]?.refs).toEqual([refs[1], refs[2]]);
  });

  it('reads how a repository was made or taken away', () => {
    expect(decodeGitDeed({ state: 'asks', commits: 4, remotes: 1 })).toEqual({ state: 'asks', commits: 4, remotes: 1 });
    expect(decodeGitDeed({ state: 'done' })).toEqual({ state: 'done', commits: 0, remotes: 0 });
    expect(decodeGitDeed({ state: 'x' })).toBeNull();
  });
});
