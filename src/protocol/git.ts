// git of a source for the client app (`git.*`) checked field by field: a state is one of a known list, a path is a path
// inside the source; what is not so is left out, and the lists are cut to the bounds of the server.
// spec: brief/client-app.md#протокол-обозревателя (main repository)
import { isSourcePath } from './explorer.js';
import { int, isObj, str } from './guard.js';

export type GitRepo = { path: string; kind: 'repository' | 'submodule' | 'created'; branch: string; head: string };
/** `off` — the folder is marked to have none; `make` — the member may make one here */
export type GitRepos = { items: GitRepo[]; off: boolean; make: boolean };
export type GitFileState = 'modified' | 'added' | 'deleted' | 'renamed' | 'copied' | 'untracked' | 'conflict';
/** a path that ends with a slash is a repository inside that is no submodule */
export type GitItem = { path: string; index: GitFileState | null; work: GitFileState | null; from: string | null };
export type GitSnapshot = { id: number; /** seconds */ at: number; reason: string };
export type GitStatus = {
  branch: string; head: string; upstream: string; ahead: number; behind: number;
  items: GitItem[]; ignored: string[]; snapshots: GitSnapshot[];
  /** not everything was given */
  more: boolean;
};
export type GitDiff = { consent: boolean; state: 'same' | 'added' | 'deleted' | 'modified'; patch: string; binary: boolean; cut: boolean };
export type GitDeed = { state: 'done' | 'not_here' | 'asks'; commits: number; remotes: number };

const STATES: readonly string[] = ['modified', 'added', 'deleted', 'renamed', 'copied', 'untracked', 'conflict'];
const KINDS: readonly string[] = ['repository', 'submodule', 'created'];
const MAX_REPOS = 50;
const MAX_ITEMS = 5001;
const MAX_SNAPSHOTS = 20;
const MAX_PATCH = 600_000;

const stateOf = (v: unknown): GitFileState | null => (typeof v === 'string' && STATES.includes(v) ? (v as GitFileState) : null);
const count = (v: unknown): number => int(v, 0) ?? 0;
const text = (v: unknown, max = 200): string => (typeof v === 'string' ? v.slice(0, max) : '');
/** a path of git: a folder has a slash at its end */
const isGitPath = (v: unknown): v is string => typeof v === 'string' && isSourcePath(v.endsWith('/') ? v.slice(0, -1) : v);

export function decodeRepos(v: unknown): GitRepos | null {
  return !isObj(v) || !Array.isArray(v.items) ? null : {
    off: v.off === true, make: v.make === true,
    items: v.items.slice(0, MAX_REPOS).flatMap((r: unknown) => (isObj(r) && (r.path === '' || isSourcePath(r.path)) && typeof r.kind === 'string' && KINDS.includes(r.kind)
      ? [{ path: r.path, kind: r.kind as GitRepo['kind'], branch: text(r.branch), head: text(r.head, 64) }] : [])),
  };
}

export function decodeStatus(v: unknown): GitStatus | null {
  if (!isObj(v) || !Array.isArray(v.items)) {
    return null;
  }
  const list = (x: unknown, max: number): unknown[] => (Array.isArray(x) ? x.slice(0, max) : []);
  return {
    branch: text(v.branch), head: text(v.head, 64), upstream: text(v.upstream), ahead: count(v.ahead), behind: count(v.behind), more: v.more === true,
    items: list(v.items, MAX_ITEMS).flatMap((i) => {
      const index = isObj(i) ? stateOf(i.index) : null;
      const work = isObj(i) ? stateOf(i.work) : null;
      return !isObj(i) || !isGitPath(i.path) || (index === null && work === null) ? [] : [{ path: i.path, index, work, from: isGitPath(i.from) ? i.from : null }];
    }),
    ignored: list(v.ignored, MAX_ITEMS).filter(isGitPath),
    snapshots: list(v.snapshots, MAX_SNAPSHOTS).flatMap((s) => {
      const id = isObj(s) ? int(s.id, 1) : null;
      return !isObj(s) || id === null ? [] : [{ id, at: count(s.at), reason: text(s.reason) }];
    }),
  };
}

export function decodeGitDiff(v: unknown): GitDiff | null {
  if (!isObj(v)) {
    return null;
  }
  if (v.consent === true) {
    return { consent: true, state: 'same', patch: '', binary: false, cut: false };
  }
  const patch = str(v.patch, MAX_PATCH);
  return patch === null || (v.state !== 'same' && v.state !== 'added' && v.state !== 'deleted' && v.state !== 'modified') ? null
    : { consent: false, state: v.state, patch, binary: v.binary === true, cut: v.cut === true };
}

export function decodeGitDeed(v: unknown): GitDeed | null {
  return isObj(v) && (v.state === 'done' || v.state === 'not_here' || v.state === 'asks') ? { state: v.state, commits: count(v.commits), remotes: count(v.remotes) } : null;
}
