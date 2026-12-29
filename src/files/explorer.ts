// The tree of one source on the screen: a folder is read when it is opened; reading again puts the new beside the old
// by path, so what is open stays open; an answer that a later one overtook is dropped; a root that could not be read is
// asked for again. What is open is kept on the device.
// spec: brief/client-app.md#панель-файлов (main repository)
// ref: references/hermes-agent/apps/desktop/src/app/right-sidebar/files/use-project-tree.ts@e96221fa — чтение при раскрытии, слияние по пути, отбрасывание запоздавших, повтор корня; отступление: несколько папок одним запросом
import { ref, shallowRef, type Ref, type ShallowRef } from 'vue';
import type { SourceEntry, SourceFolder } from '../protocol/index.js';
import { defaultStorage, type SettingsStorage } from '../settings/index.js';
import { joinPath, parentOf, type Folder } from './tree.js';

export const FILES_KEY = 'mercurius.files';
/** folders asked for at once (the bound of the server) */
const AT_ONCE = 16;
const MAX_OPEN = 200;
const MAX_SOURCES = 30;
/** the tree is read again at most this often, ms */
const REFRESH_EVERY = 1500;
const ROOT_AGAIN = 3000;
const ROOT_TRIES = 5;

export interface Explorer {
  readonly folders: Readonly<ShallowRef<ReadonlyMap<string, Folder>>>;
  readonly open: Readonly<ShallowRef<ReadonlySet<string>>>;
  /** why the last reading failed; '' — it did not */
  readonly error: Readonly<Ref<string>>;
  toggle(path: string, open: boolean): void;
  retry(path: string): void;
  /** reads what is open again, soon: several asks in a row are one */
  refresh(): void;
  /** opens the folders above a path */
  reveal(path: string): void;
  dispose(): void;
}

function readKept(storage: SettingsStorage): Record<string, string[]> {
  try {
    const v: unknown = JSON.parse(storage.get(FILES_KEY) ?? '{}');
    return typeof v !== 'object' || v === null || Array.isArray(v) ? {}
      : Object.fromEntries(Object.entries(v).filter((e): e is [string, string[]] => Array.isArray(e[1]) && e[1].every(p => typeof p === 'string')));
  } catch {
    return {};
  }
}

/** Keeps the open folders of a source, the source used last at the end; the oldest go. */
function keep(storage: SettingsStorage, source: string, open: ReadonlySet<string>): void {
  const others = Object.entries(readKept(storage)).filter(([s]) => s !== source);
  storage.set(FILES_KEY, JSON.stringify(Object.fromEntries([...others, [source, [...open]]].slice(-MAX_SOURCES))));
}

const sameEntries = (a: readonly SourceEntry[], b: readonly SourceEntry[]): boolean => a.length === b.length && JSON.stringify(a) === JSON.stringify(b);

export function createExplorer(o: { source: string; list: (source: string, paths: string[]) => Promise<SourceFolder[] | { error: string }>; storage?: SettingsStorage }): Explorer {
  const storage = o.storage ?? defaultStorage();
  const folders = shallowRef<ReadonlyMap<string, Folder>>(new Map());
  const open = shallowRef<ReadonlySet<string>>(new Set((Object.hasOwn(readKept(storage), o.source) ? readKept(storage)[o.source]! : []).slice(0, MAX_OPEN)));
  const error = ref('');
  /** the last asking for each path: an answer to an earlier one is dropped */
  const asked = new Map<string, number>();
  let turn = 0;
  let gone = false;
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let rootTimer: ReturnType<typeof setTimeout> | null = null;
  let readAt = -Infinity;

  /** the open folders in sight: every folder above them is open as well */
  const inSight = (): string[] => [...open.value].filter((p) => {
    for (let up = parentOf(p); up !== ''; up = parentOf(up)) {
      if (!open.value.has(up)) {
        return false;
      }
    }
    return true;
  });

  function setOpen(next: ReadonlySet<string>): void {
    open.value = next;
    keep(storage, o.source, next);
  }

  /** Takes away what lay under folders that are there no more. */
  function prune(next: Map<string, Folder>, path: string, entries: readonly SourceEntry[]): void {
    const here = new Set(entries.filter(e => e.kind === 'folder').map(e => joinPath(path, e.name)));
    const lost = [...new Set([...next.keys(), ...open.value])].filter(p => p !== '' && parentOf(p) === path && !here.has(p));
    if (lost.length === 0) {
      return;
    }
    const under = (p: string): boolean => lost.some(l => p === l || p.startsWith(l + '/'));
    for (const p of [...next.keys()]) {
      if (under(p)) {
        next.delete(p);
      }
    }
    if ([...open.value].some(under)) {
      setOpen(new Set([...open.value].filter(p => !under(p))));
    }
  }

  /** whether the folder above still has this one, as far as is known */
  const holds = (above: Folder | undefined, path: string): boolean => above !== undefined
    && (above.state !== 'ready' || above.more > 0 || above.entries.some(e => e.kind === 'folder' && joinPath(parentOf(path), e.name) === path));

  function take(answers: readonly SourceFolder[]): void {
    const next = new Map(folders.value);
    for (const f of answers) {
      // asked together with the folder above, which says it is there no more
      if (f.path !== '' && !holds(next.get(parentOf(f.path)), f.path)) {
        continue;
      }
      if (f.state === 'ready') {
        const before = next.get(f.path);
        const entries = before?.state === 'ready' && sameEntries(before.entries as readonly SourceEntry[], f.items) ? before.entries : f.items;
        next.set(f.path, { state: 'ready', entries, more: f.more });
        if (f.more === 0) {
          prune(next, f.path, f.items);
        }
      } else if (f.state === 'failed') {
        next.set(f.path, { state: 'failed', entries: [], more: 0 });
      }
    }
    folders.value = next;
  }

  async function read(paths: readonly string[]): Promise<void> {
    const mine = ++turn;
    paths.forEach(p => asked.set(p, mine));
    const fresh = paths.filter(p => folders.value.get(p)?.state !== 'ready');
    if (fresh.length > 0) {
      const next = new Map(folders.value);
      fresh.forEach(p => next.set(p, { state: 'reading', entries: [], more: 0 }));
      folders.value = next;
    }
    let left = [...paths];
    while (left.length > 0) {
      const part = left.slice(0, AT_ONCE);
      const got = await o.list(o.source, part);
      if (gone) {
        return;
      }
      const current = (p: string): boolean => asked.get(p) === mine;
      if ('error' in got) {
        error.value = got.error;
        // what was read before stays; what was not says so
        take(left.filter(p => current(p) && folders.value.get(p)?.state !== 'ready').map(path => ({ path, state: 'failed' as const })));
        if (left.includes('') && current('')) {
          againRoot();
        }
        return;
      }
      error.value = '';
      take(got.filter(f => current(f.path)));
      if (part.includes('')) {
        tries = 0;
      }
      // what did not fit the answer is asked for again; a server that gives nothing is not asked for ever
      const later = got.filter(f => f.state === 'later').map(f => f.path);
      const rest = left.slice(AT_ONCE);
      if (later.length === part.length) {
        take(later.filter(current).map(path => ({ path, state: 'failed' as const })));
        left = rest;
      } else {
        left = [...later, ...rest].filter(current);
      }
    }
  }

  /** The root is asked for again by itself: a sandbox may be starting. */
  function againRoot(): void {
    if (rootTimer === null && tries < ROOT_TRIES) {
      tries++;
      rootTimer = setTimeout(() => {
        rootTimer = null;
        now();
      }, ROOT_AGAIN);
    }
  }

  function now(): void {
    readAt = Date.now();
    void read(['', ...inSight()]);
  }

  now();
  return {
    folders,
    open,
    error,
    toggle(path, isOpen) {
      if (isOpen === open.value.has(path)) {
        return;
      }
      if (isOpen && open.value.size >= MAX_OPEN) {
        // the folder opened first closes
        setOpen(new Set([...open.value].slice(1)));
      }
      setOpen(isOpen ? new Set([...open.value, path]) : new Set([...open.value].filter(p => p !== path)));
      if (isOpen) {
        // what was open under it comes into sight with it
        void read([path, ...inSight().filter(p => p.startsWith(path + '/'))]);
      }
    },
    retry(path) {
      tries = 0;
      void read([path]);
    },
    refresh() {
      if (timer === null && !gone) {
        timer = setTimeout(() => {
          timer = null;
          now();
        }, Math.max(0, readAt + REFRESH_EVERY - Date.now()));
      }
    },
    reveal(path) {
      const above: string[] = [];
      for (let up = parentOf(path); up !== ''; up = parentOf(up)) {
        above.unshift(up);
      }
      const closed = above.filter(p => !open.value.has(p));
      if (closed.length > 0) {
        setOpen(new Set([...open.value, ...closed].slice(-MAX_OPEN)));
        void read(closed);
      }
    },
    dispose() {
      gone = true;
      for (const t of [timer, rootTimer]) {
        if (t !== null) {
          clearTimeout(t);
        }
      }
    },
  };
}
