// git of one source on the screen: its repositories, the state of their files, and what a row of the tree says of it.
// One reading at a time, a repository after a repository, only those that somebody looks at; after a pass there is a
// rest no shorter than the pass was. Paths here are paths of the source, not of a repository.
// spec: brief/client-app.md#git-в-обозревателе (main repository)
// ref: references/hermes-agent/apps/desktop/src/app/right-sidebar/review/tree-data.ts@e96221fa:L60-L150 — дерево изменённых файлов из плоского списка; отступление: папки не сжимаются в цепочки, несколько репозиториев, строки строит общее дерево файлов
import { computed, ref, shallowRef, type Ref, type ShallowRef } from 'vue';
import type { Session } from '../app/session.js';
import type { GitFileState, GitItem, GitRepo, GitRepos, GitStatus } from '../protocol/index.js';
import { joinPath, parentOf, type Entry, type Folder } from './tree.js';

export type Tone = 'conflict' | 'deleted' | 'modified' | 'added' | 'untracked';
export type FileState = {
  letter: string; tone: Tone;
  /** in the index: whole, or changed once more since; null — not there */
  staged: 'all' | 'part' | null;
  state: GitFileState; item: GitItem;
};
/** what git says of a row of the tree */
export type RowLook = { tone?: Tone | undefined; file?: FileState | undefined; ignored?: boolean };
export type RepoOnScreen = GitRepo & { /** null — not read yet */ status: GitStatus | null; /** ms */ readAt: number };

export interface GitPlace {
  readonly repos: Readonly<ShallowRef<readonly RepoOnScreen[]>>;
  /** the repositories were read at least once */
  readonly known: Readonly<Ref<boolean>>;
  readonly off: Readonly<Ref<boolean>>;
  readonly make: Readonly<Ref<boolean>>;
  /** the member may change the repositories */
  readonly act: Readonly<Ref<boolean>>;
  /** branches, their comparison and the authors of lines may be asked for */
  readonly branches: Readonly<Ref<boolean>>;
  /** why the last reading failed; '' — it did not */
  readonly error: Readonly<Ref<string>>;
  /** Which repositories somebody looks at, by their paths; returns the word that they do no more. */
  use(needs: (repo: string) => boolean): () => void;
  /** reads everything needed again, soon: several asks in a row are one */
  refresh(): void;
  /** reads what became needed and was not read yet */
  fill(): void;
  /** the repository a path lies in, the innermost one */
  repoOf(path: string): RepoOnScreen | undefined;
  stateOf(path: string): FileState | undefined;
  folderTone(path: string): Tone | undefined;
  ignored(path: string): boolean;
  /** the changed files as folders of a tree; a repository inside is a row of its own with its whole path */
  changed(): ReadonlyMap<string, Folder>;
  dispose(): void;
}

const REST = 1500;
/** the stronger one is what a folder says of its files */
const ORDER: readonly Tone[] = ['untracked', 'added', 'modified', 'deleted', 'conflict'];
const LETTERS: Record<GitFileState, string> = { modified: 'M', added: 'A', deleted: 'D', renamed: 'R', copied: 'C', untracked: 'U', conflict: '!' };

function read(item: GitItem): FileState {
  const { index, work } = item;
  // a file put into the index as new, or under a new name, stays so when it is changed again; one taken away is away
  const state: GitFileState = work === 'conflict' || index === 'conflict' ? 'conflict'
    : work === 'deleted' ? 'deleted' : index === 'added' || index === 'renamed' || index === 'copied' ? index : (work ?? index)!;
  const tone: Tone = state === 'renamed' || state === 'copied' ? 'modified' : state;
  return { letter: LETTERS[state], tone, state, item, staged: index === null || state === 'conflict' ? null : work === null ? 'all' : 'part' };
}

/** a file of a commit: there is no index to tell of */
export function lookOfState(state: GitFileState, path: string, from: string | null): RowLook {
  const file = read({ path, index: null, work: state, from });
  return { file, tone: file.tone };
}

const inside = (repo: string, path: string): boolean => repo === '' || path === repo || path.startsWith(repo + '/');
/** A path of a repository from the one of the source; null — it is not in it. */
export const pathInRepo = (repo: string, path: string): string | null => (!inside(repo, path) || path === repo ? null : repo === '' ? path : path.slice(repo.length + 1));

export function createGit(o: { repos: () => Promise<GitRepos | { error: string }>; status: (repo: string) => Promise<GitStatus | { error: string }> }): GitPlace {
  const repos = shallowRef<readonly RepoOnScreen[]>([]);
  const known = ref(false);
  const off = ref(false);
  const make = ref(false);
  const act = ref(false);
  const branches = ref(false);
  const error = ref('');
  const needs = new Set<(repo: string) => boolean>();
  let gone = false;
  let running = false;
  /** asked for while a pass was going: everything again, or only what is missing */
  let next: 'all' | 'missing' | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let freeAt = -Infinity;
  /** could not be read: not asked for again until everything is */
  const refused = new Set<string>();

  async function pass(all: boolean): Promise<void> {
    running = true;
    const from = Date.now();
    let listed = true;
    if (all) {
      const got = await o.repos();
      if (gone) {
        return;
      }
      refused.clear();
      if ('error' in got) {
        listed = false;
        error.value = got.error;
      } else {
        const before = new Map(repos.value.map(r => [r.path, r]));
        [error.value, off.value, make.value, act.value, branches.value, known.value] = ['', got.off, got.make, got.act === true, got.branches === true, true];
        repos.value = got.items.map(r => ({ ...r, status: before.get(r.path)?.status ?? null, readAt: before.get(r.path)?.readAt ?? 0 }));
      }
    }
    if (listed) {
      const read = new Set<string>();
      for (;;) {
        const one = repos.value.find(r => !read.has(r.path) && !refused.has(r.path) && (all || r.status === null) && [...needs].some(n => n(r.path)));
        if (one === undefined) {
          break;
        }
        read.add(one.path);
        const got = await o.status(one.path);
        if (gone) {
          return;
        }
        if ('error' in got) {
          refused.add(one.path);
          error.value = got.error;
        } else {
          repos.value = repos.value.map(r => (r.path === one.path ? { ...r, branch: got.branch, head: got.head, status: got, readAt: Date.now() } : r));
        }
      }
    }
    running = false;
    if (all) {
      freeAt = Date.now() + Math.max(REST, Date.now() - from);
    }
    const again = next;
    next = null;
    if (again === 'all') {
      refresh();
    } else if (again === 'missing') {
      fill();
    }
  }

  function refresh(): void {
    if (gone || timer !== null) {
      return;
    }
    if (running) {
      next = 'all';
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      if (running) {
        next = 'all';
      } else {
        void pass(true);
      }
    }, Math.max(0, freeAt - Date.now()));
  }
  function fill(): void {
    if (gone || !known.value) {
      return;
    }
    if (running) {
      next ??= 'missing';
    } else if (repos.value.some(r => r.status === null && !refused.has(r.path) && [...needs].some(n => n(r.path)))) {
      void pass(false);
    }
  }

  const index = computed(() => {
    const files = new Map<string, FileState>();
    const folders = new Map<string, Tone>();
    const left = new Set<string>();
    for (const r of repos.value) {
      for (const i of r.status?.items ?? []) {
        const path = joinPath(r.path, i.path.replace(/\/$/, ''));
        const state = read(i);
        files.set(path, state);
        for (let up = parentOf(path); up !== ''; up = parentOf(up)) {
          const has = folders.get(up);
          if (has !== undefined && ORDER.indexOf(has) >= ORDER.indexOf(state.tone)) {
            break;
          }
          folders.set(up, state.tone);
        }
      }
      r.status?.ignored.forEach(i => left.add(joinPath(r.path, i.replace(/\/$/, ''))));
    }
    return { files, folders, left };
  });

  const changed = computed((): ReadonlyMap<string, Folder> => {
    const out = new Map<string, { state: 'reading' | 'ready'; entries: Entry[]; more: number }>([['', { state: 'ready', entries: [], more: 0 }]]);
    const rows = new Set(repos.value.map(r => r.path));
    const folder = (path: string, stop: string): { entries: Entry[] } => {
      let at = out.get(path);
      if (at === undefined) {
        at = { state: 'ready', entries: [], more: 0 };
        out.set(path, at);
        if (path !== stop) {
          const up = parentOf(path);
          // the folders of the root repository and the rows of the others stand together at the top
          folder(up.length < stop.length ? stop : up, stop).entries.push({ name: path.slice(up === '' ? 0 : up.length + 1), kind: 'folder' });
        }
      }
      return at;
    };
    for (const r of repos.value) {
      const items = r.status?.items.filter(i => !rows.has(joinPath(r.path, i.path.replace(/\/$/, '')))) ?? [];
      if (r.path !== '' && (items.length > 0 || index.value.files.has(r.path))) {
        out.get('')!.entries.push({ name: r.path, kind: 'folder', repo: true });
        out.set(r.path, { state: r.status === null ? 'reading' : 'ready', entries: [], more: 0 });
      }
      for (const i of items) {
        const path = joinPath(r.path, i.path.replace(/\/$/, ''));
        const up = parentOf(path);
        const state = index.value.files.get(path);
        folder(up.length < r.path.length ? r.path : up, r.path).entries.push({ name: path.slice(up === '' ? 0 : up.length + 1), kind: 'file', ...(state?.state === 'deleted' ? { gone: true } : {}) });
      }
    }
    return out;
  });

  refresh();
  return {
    repos, known, off, make, act, branches, error, refresh, fill,
    use(n) {
      needs.add(n);
      fill();
      return () => void needs.delete(n);
    },
    repoOf: path => repos.value.reduce<RepoOnScreen | undefined>((best, r) => (inside(r.path, path) && (best === undefined || r.path.length > best.path.length) ? r : best), undefined),
    stateOf: path => index.value.files.get(path),
    folderTone: path => [index.value.folders.get(path), index.value.files.get(path)?.tone].reduce((a, b) => (b === undefined || (a !== undefined && ORDER.indexOf(a) >= ORDER.indexOf(b)) ? a : b), undefined),
    ignored(path) {
      for (let at = path; at !== ''; at = parentOf(at)) {
        if (index.value.left.has(at)) {
          return true;
        }
      }
      return false;
    },
    changed: () => changed.value,
    dispose() {
      gone = true;
      clearTimeout(timer ?? undefined);
    },
  };
}

const shared = new WeakMap<object, Map<string, { place: GitPlace; users: number }>>();
/** The git of a source, one for everything on the screen that shows it; null — the server does not offer it. */
export function shareGit(session: Session, source: string): { place: GitPlace; release: () => void } | null {
  if (!session.has('explorer.git')) {
    return null;
  }
  const all = shared.get(session) ?? new Map<string, { place: GitPlace; users: number }>();
  shared.set(session, all);
  // another member signed in on the same session sees nothing of the one before
  const key = String(session.agent.value.member?.id ?? 0) + ' ' + source;
  const at = all.get(key) ?? { place: createGit({ repos: () => session.gitRepos(source), status: repo => session.gitStatus(source, repo) }), users: 0 };
  all.set(key, at);
  at.users++;
  let released = false;
  return { place: at.place, release: () => {
    if (!released) {
      released = true;
      if (--at.users === 0) {
        at.place.dispose();
        all.delete(key);
      }
    }
  } };
}
