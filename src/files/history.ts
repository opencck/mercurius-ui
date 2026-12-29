// The commits of a repository, page after page. The first page fixes the commit the list begins with, so a commit made
// meanwhile moves nothing: the list is read anew when the person asks, or by itself while it stands at its start.
// spec: brief/client-app.md#панель-истории (main repository)
import { ref, shallowRef, type Ref, type ShallowRef } from 'vue';
import type { GitCommitRow, GitLog, GitLogWish } from '../protocol/index.js';
import { parentOf, type Entry, type Folder } from './tree.js';

type Wish = Omit<GitLogWish, 'path'>;
/** where the list begins, and what is in it: `from` '' — the commit the folder stands at */
export type Range = { from: string; all?: boolean; without?: string };
export interface History {
  readonly items: Readonly<ShallowRef<readonly GitCommitRow[]>>;
  readonly more: Readonly<Ref<boolean>>;
  readonly reading: Readonly<Ref<boolean>>;
  readonly error: Readonly<Ref<string>>;
  /** the last page is not all there is: the server ran out of time */
  readonly late: Readonly<Ref<boolean>>;
  /** the commit the list begins with; '' — nothing was read, or there are no commits */
  readonly from: Readonly<Ref<string>>;
  start(query: string, by: 'text' | 'author', range?: Range): Promise<void>;
  next(): Promise<void>;
}

/** as far as the server goes from the first commit */
const MAX_SKIP = 100_000;

export function createHistory(log: (o: Wish) => Promise<GitLog | { error: string }>): History {
  const items = shallowRef<readonly GitCommitRow[]>([]);
  const more = ref(false);
  const reading = ref(false);
  const error = ref('');
  const late = ref(false);
  const from = ref('');
  let turn = 0;
  let wish: Omit<Wish, 'skip'> = { from: '', query: '', by: 'text' };
  /** how many the server gave, those already here too: of every branch a new commit moves the pages */
  let given = 0;

  async function read(first: boolean): Promise<void> {
    const mine = ++turn;
    reading.value = true;
    const got = await log({ ...wish, from: first ? wish.from : from.value, skip: first ? 0 : given });
    if (mine !== turn) {
      return;
    }
    reading.value = false;
    if ('error' in got) {
      error.value = got.error;
      more.value = false;
      return;
    }
    error.value = '';
    late.value = got.late;
    from.value = got.from;
    given = (first ? 0 : given) + got.items.length;
    const here = new Set(first ? [] : items.value.map(i => i.hash));
    items.value = first ? got.items : [...items.value, ...got.items.filter(i => !here.has(i.hash))];
    more.value = got.more && got.items.length > 0 && given < MAX_SKIP;
  }
  return {
    items, more, reading, error, late, from,
    start(query, by, range = { from: '' }) {
      wish = { query, by, ...range };
      return read(true);
    },
    next: () => (reading.value || !more.value ? Promise.resolve() : read(false)),
  };
}

/** Files by their paths as folders of a tree. */
export function foldersOf(files: readonly { path: string; gone?: boolean }[]): Map<string, Folder> {
  const out = new Map<string, { state: 'ready'; entries: Entry[]; more: number }>([['', { state: 'ready', entries: [], more: 0 }]]);
  const folder = (path: string): { entries: Entry[] } => {
    let at = out.get(path);
    if (at === undefined) {
      at = { state: 'ready', entries: [], more: 0 };
      out.set(path, at);
      folder(parentOf(path)).entries.push({ name: path.slice(path.lastIndexOf('/') + 1), kind: 'folder' });
    }
    return at;
  };
  for (const f of files) {
    folder(parentOf(f.path)).entries.push({ name: f.path.slice(f.path.lastIndexOf('/') + 1), kind: 'file', ...(f.gone === true ? { gone: true } : {}) });
  }
  return out;
}
