// git of a source for the client app (`git.*`) checked field by field: a state is one of a known list, a path is a path
// inside the source; what is not so is left out, and the lists are cut to the bounds of the server.
// spec: brief/client-app.md#протокол-обозревателя (main repository)
import { isSourcePath } from './explorer.js';
import { int, isObj, str } from './guard.js';

export type GitRepo = { path: string; kind: 'repository' | 'submodule' | 'created'; branch: string; head: string };
/** `off` — the folder is marked to have none; `make` — the member may make one here; `act` — may change those that are */
export type GitRepos = { items: GitRepo[]; off: boolean; make: boolean; act?: boolean; /** branches, their comparison and the authors of lines may be asked for */ branches?: boolean };
export type GitFileState = 'modified' | 'added' | 'deleted' | 'renamed' | 'copied' | 'untracked' | 'conflict';
/** a path that ends with a slash is a repository inside that is no submodule */
export type GitItem = { path: string; index: GitFileState | null; work: GitFileState | null; from: string | null };
export type GitSnapshot = { id: number; /** seconds */ at: number; reason: string };
export type GitStatus = {
  branch: string; head: string; upstream: string; ahead: number; behind: number;
  items: GitItem[]; ignored: string[]; snapshots: GitSnapshot[];
  /** not everything was given */
  more: boolean;
  /** a print of what is in the index: a commit is asked for with it */
  staged: string;
};
export type GitDiff = { consent: boolean; state: 'same' | 'added' | 'deleted' | 'modified'; patch: string; binary: boolean; cut: boolean };
export type GitDeed = { state: 'done' | 'not_here' | 'asks'; commits: number; remotes: number };

export type GitRef = { kind: 'head' | 'branch' | 'remote' | 'tag'; name: string };
export type GitCommitRow = {
  hash: string; parents: string[]; author: string; mail: string; /** seconds */ at: number; refs: GitRef[]; subject: string;
  /** in the history of a file: its name in that commit */
  path: string | null;
};
/** `from` — the commit the list begins with; the next pages are asked for with it */
export type GitLog = { from: string; more: boolean; /** the server did not get to the end: what is not there may be */ late: boolean; items: GitCommitRow[] };
export type GitCommitFile = { path: string; state: GitFileState; from: string | null; /** lines; null — not a text */ added: number | null; removed: number | null };
export type GitCommit = GitCommitRow & { message: string; cut: boolean; more: boolean; files: GitCommitFile[] };
/** a file as it was; `text` null — not a text, or too long */
export type GitOldFile = { consent: boolean; size: number; text: string | null };
/** `all` — of every branch; `without` — a commit: what it has behind it is left out */
export type GitLogWish = { path: string; from: string; skip: number; query: string; by: 'text' | 'author'; all?: boolean; without?: string };
export type GitBranch = { kind: 'branch' | 'remote' | 'tag'; name: string; hash: string; /** seconds */ at: number; subject: string; head: boolean };
export type GitBranches = { items: GitBranch[]; more: boolean };
/** `base` — the last commit both have, null — there is none; `ahead` null — not counted in time */
export type GitCompare = { base: string | null; ahead: number | null; behind: number | null; files: GitCommitFile[]; more: boolean };
export type GitLineCommit = { hash: string; author: string; mail: string; /** seconds */ at: number; subject: string };
/** `lines` — the first line from 1, how many, which commit; -1 — not in a commit yet */
export type GitBlame = { consent: boolean; /** the server did not get to the end */ late: boolean; commits: GitLineCommit[]; lines: [number, number, number][] };

/** What a person does to a repository (`git.act`); `remotes`, `accesses` and `access` have answers of their own. */
export type GitOp = 'stage' | 'unstage' | 'restore' | 'commit' | 'remote.set' | 'remote.drop' | 'fetch' | 'pull' | 'push';
const ACTED = ['done', 'nothing', 'diverged', 'rejected', 'denied', 'busy', 'filters', 'changed', 'unkept', 'author', 'access', 'asks', 'failed'] as const;
/** `text` — what git said when the app has no word for it; `skipped` — places of secrets left out */
export type GitActed = { state: (typeof ACTED)[number]; text: string; skipped: string[] };
/** `usable` — an address the app goes to; `access` — by what this member gets in: a name, never a value */
export type GitRemote = { name: string; url: string; usable: boolean; access: { kind: 'secret' | 'key'; name: string; user: string } | null };
/** `own` — a machine gets in by its own settings */
export type GitRemotes = { items: GitRemote[]; own: boolean };
export type GitAccesses = { secrets: string[]; keys: string[] };
export type GitAuthor = { name: string; mail: string };

const REFS: readonly string[] = ['head', 'branch', 'remote', 'tag'];
const MAX_COMMITS = 100;
/** the last second a Date may have: a commit names any */
const MAX_TIME = 8_640_000_000_000;
const MAX_MESSAGE = 20_000;
/** a whole hash: nothing else names a commit in a request or in a pane */
export const isHash = (v: unknown): v is string => typeof v === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(v);

const STATES: readonly string[] = ['modified', 'added', 'deleted', 'renamed', 'copied', 'untracked', 'conflict'];
const KINDS: readonly string[] = ['repository', 'submodule', 'created'];
const MAX_REPOS = 50;
const MAX_ITEMS = 5001;
const MAX_SNAPSHOTS = 20;
const MAX_PATCH = 600_000;
const MAX_BRANCHES = 300;
const MAX_RUNS = 20_000;

const stateOf = (v: unknown): GitFileState | null => (typeof v === 'string' && STATES.includes(v) ? (v as GitFileState) : null);
const count = (v: unknown): number => int(v, 0) ?? 0;
const text = (v: unknown, max = 200): string => (typeof v === 'string' ? v.slice(0, max) : '');
/** a path of git: a folder has a slash at its end */
const isGitPath = (v: unknown): v is string => typeof v === 'string' && isSourcePath(v.endsWith('/') ? v.slice(0, -1) : v);

export function decodeRepos(v: unknown): GitRepos | null {
  return !isObj(v) || !Array.isArray(v.items) ? null : {
    off: v.off === true, make: v.make === true, act: v.act === true, branches: v.branches === true,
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
    branch: text(v.branch), head: text(v.head, 64), upstream: text(v.upstream), ahead: count(v.ahead), behind: count(v.behind), more: v.more === true, staged: typeof v.staged === 'string' && /^[0-9a-f]{64}$/.test(v.staged) ? v.staged : '',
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

const filesOf = (v: unknown): GitCommitFile[] => (Array.isArray(v) ? v.slice(0, MAX_ITEMS) : []).flatMap((f: unknown) => {
  const state = isObj(f) ? stateOf(f.state) : null;
  return !isObj(f) || state === null || !isSourcePath(f.path) ? [] : [{ path: f.path, state, from: isSourcePath(f.from) ? f.from : null, added: int(f.added, 0), removed: int(f.removed, 0) }];
});

function rowOf(v: unknown): GitCommitRow | null {
  return !isObj(v) || !isHash(v.hash) ? null : {
    hash: v.hash, parents: (Array.isArray(v.parents) ? v.parents.slice(0, 100) : []).filter(isHash), author: text(v.author), mail: text(v.mail), at: Math.min(count(v.at), MAX_TIME), subject: text(v.subject, 300),
    path: isSourcePath(v.path) ? v.path : null,
    // origin/HEAD only says which branch of origin is the main one: it is told beside that branch
    refs: (Array.isArray(v.refs) ? v.refs.slice(0, 20) : []).flatMap((r: unknown) => (isObj(r) && typeof r.kind === 'string' && REFS.includes(r.kind) && text(r.name) !== '' && !(r.kind === 'remote' && text(r.name).endsWith('/HEAD')) ? [{ kind: r.kind as GitRef['kind'], name: text(r.name) }] : [])),
  };
}

export function decodeLog(v: unknown): GitLog | null {
  return !isObj(v) || !Array.isArray(v.items) || (v.from !== '' && !isHash(v.from)) ? null
    : { from: v.from, more: v.more === true, late: v.late === true, items: v.items.slice(0, MAX_COMMITS).flatMap(i => rowOf(i) ?? []) };
}

export function decodeCommit(v: unknown): GitCommit | null {
  const row = rowOf(v);
  return row === null || !isObj(v) ? null : {
    ...row, message: text(v.message, MAX_MESSAGE), cut: v.cut === true, more: v.more === true,
    files: filesOf(v.files),
  };
}

export function decodeBranches(v: unknown): GitBranches | null {
  return !isObj(v) || !Array.isArray(v.items) ? null : {
    more: v.more === true,
    items: v.items.slice(0, MAX_BRANCHES).flatMap((b: unknown) => (isObj(b) && (b.kind === 'branch' || b.kind === 'remote' || b.kind === 'tag') && isHash(b.hash) && text(b.name) !== ''
      ? [{ kind: b.kind, name: text(b.name), hash: b.hash, at: Math.min(count(b.at), MAX_TIME), subject: text(b.subject, 300), head: b.head === true }] : [])),
  };
}

export function decodeCompare(v: unknown): GitCompare | null {
  return !isObj(v) || !Array.isArray(v.files) || (v.base !== null && !isHash(v.base)) ? null
    : { base: v.base, ahead: int(v.ahead, 0), behind: int(v.behind, 0), files: filesOf(v.files), more: v.more === true };
}

export function decodeBlame(v: unknown): GitBlame | null {
  if (!isObj(v)) {
    return null;
  }
  if (v.consent === true) {
    return { consent: true, late: false, commits: [], lines: [] };
  }
  if (!Array.isArray(v.commits) || !Array.isArray(v.lines)) {
    return null;
  }
  const commits = v.commits.slice(0, MAX_RUNS).map((c: unknown): GitLineCommit | null => (isObj(c) && isHash(c.hash) ? { hash: c.hash, author: text(c.author), mail: text(c.mail), at: Math.min(count(c.at), MAX_TIME), subject: text(c.subject, 300) } : null));
  // the lines name commits by their place: one wrong commit and the names would stand at others' lines
  return commits.includes(null) ? null : {
    consent: false, late: v.late === true, commits: commits.flatMap(c => c ?? []),
    lines: v.lines.slice(0, MAX_RUNS).flatMap((l: unknown): [number, number, number][] => {
      const [from, many, which] = Array.isArray(l) ? [int(l[0], 1), int(l[1], 1), int(l[2], -1)] : [null, null, null];
      return from === null || many === null || which === null || which >= commits.length ? [] : [[from, many, which]];
    }),
  };
}

export function decodeOldFile(v: unknown): GitOldFile | null {
  return !isObj(v) ? null : v.consent === true ? { consent: true, size: 0, text: null } : { consent: false, size: count(v.size), text: str(v.text, MAX_PATCH) };
}

export function decodeActed(v: unknown): GitActed | null {
  return !isObj(v) ? null : {
    state: ACTED.find(s => s === v.state) ?? 'failed', text: text(v.text, 2500),
    skipped: (Array.isArray(v.skipped) ? v.skipped.slice(0, 100) : []).filter(isSourcePath),
  };
}

export function decodeRemotes(v: unknown): GitRemotes | null {
  return !isObj(v) || !Array.isArray(v.items) ? null : {
    own: v.own === true,
    items: v.items.slice(0, 50).flatMap((r: unknown) => {
      const a = isObj(r) && isObj(r.access) ? r.access : null;
      return !isObj(r) || text(r.name) === '' ? [] : [{
        name: text(r.name), url: text(r.url, 1000), usable: r.usable === true,
        access: a === null || (a.kind !== 'secret' && a.kind !== 'key') || text(a.name) === '' ? null : { kind: a.kind, name: text(a.name), user: text(a.user) },
      }];
    }),
  };
}

export function decodeAccesses(v: unknown): GitAccesses | null {
  const names = (x: unknown): string[] => (Array.isArray(x) ? x.slice(0, 500) : []).flatMap((n: unknown) => (text(n) === '' ? [] : [text(n)]));
  return !isObj(v) ? null : { secrets: names(v.secrets), keys: names(v.keys) };
}

export function decodeAuthor(v: unknown): GitAuthor | null {
  return !isObj(v) ? null : { name: text(v.name), mail: text(v.mail) };
}
