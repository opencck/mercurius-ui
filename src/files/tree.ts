// The tree of files as a list of rows: what is open is put in place under its folder. A folder is read when it is
// opened, so a row may say that it is being read, is empty, could not be read or has more than was given.
// spec: brief/client-app.md#панель-файлов (main repository)
// ref: references/hermes-agent/apps/desktop/src/app/right-sidebar/files/tree.tsx@e96221fa:L108-L172 — строки с глубиной и заглушками «читается»; отступление: без библиотеки дерева, список строк считается заново из папок
export type Entry = {
  name: string;
  kind: 'file' | 'folder' | 'link';
  /** left out by .gitignore */
  ignored?: boolean;
  /** a place where secrets are kept */
  secret?: boolean;
  /** a repository of its own */
  repo?: boolean;
  /** changed by git only: the file is there no more */
  gone?: boolean;
};
export type Folder = { state: 'reading' | 'ready' | 'failed'; entries: readonly Entry[]; /** how many were not given */ more: number };

export type TreeRow = { key: string; path: string; depth: number } & (
  | { kind: 'folder'; name: string; open: boolean; entry: Entry }
  | { kind: 'file' | 'link'; name: string; entry: Entry }
  | { kind: 'more'; count: number }
  | { kind: 'reading' | 'empty' | 'failed' });

const order = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const sorted = new WeakMap<readonly Entry[], Entry[]>();

function inOrder(entries: readonly Entry[]): Entry[] {
  let at = sorted.get(entries);
  if (at === undefined) {
    at = [...entries].sort((a, b) => Number(b.kind === 'folder') - Number(a.kind === 'folder') || order.compare(a.name, b.name) || (a.name < b.name ? -1 : 1));
    sorted.set(entries, at);
  }
  return at;
}

export const joinPath = (folder: string, name: string): string => (folder === '' ? name : `${folder}/${name}`);
export const parentOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

/** The rows under the root (the folder with an empty path); `open` — the paths of open folders. */
export function rowsOfTree(folders: ReadonlyMap<string, Folder>, open: ReadonlySet<string>): TreeRow[] {
  const out: TreeRow[] = [];
  const add = (path: string, depth: number): void => {
    const folder = folders.get(path);
    const note = (kind: 'reading' | 'empty' | 'failed'): void => void out.push({ key: `${kind}:${path}`, kind, path, depth });
    if (folder === undefined || (folder.state === 'reading' && folder.entries.length === 0)) {
      note('reading');
      return;
    }
    if (folder.state === 'failed') {
      note('failed');
      return;
    }
    for (const entry of inOrder(folder.entries)) {
      const at = joinPath(path, entry.name);
      if (entry.kind === 'folder') {
        const isOpen = open.has(at);
        out.push({ key: at, kind: 'folder', path: at, depth, name: entry.name, open: isOpen, entry });
        if (isOpen) {
          add(at, depth + 1);
        }
      } else {
        // a commit may put a file in the place of a folder: the rows are two
        out.push({ key: `file:${at}`, kind: entry.kind, path: at, depth, name: entry.name, entry });
      }
    }
    if (folder.more > 0) {
      out.push({ key: `more:${path}`, kind: 'more', path, depth, count: folder.more });
    } else if (folder.entries.length === 0) {
      note('empty');
    }
  };
  add('', 0);
  return out;
}
