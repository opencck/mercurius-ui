// The files of a source for the client app (`explorer.*`) checked field by field: an entry of a wrong shape, or whose
// name is not one name, is left out; texts and lists are cut to the bounds of the server.
// spec: brief/client-app.md#протокол-обозревателя (main repository)
import { decodeTicket } from './api.js';
import { int, isObj, str } from './guard.js';

export type SourceRow = {
  id: string; kind: 'sandbox' | 'machine'; online: boolean;
  /** of a machine */
  name?: string;
  /** whose the machine is, when it is not the member's own */
  holder?: string;
  /** why a machine is not read now: it is not on the line, or its client does not know how */
  why?: 'offline' | 'old';
  /** the member may change what lies there */
  edit?: boolean;
};
export type SourceEntry = {
  name: string; kind: 'file' | 'folder' | 'link'; size: number; modified: number;
  /** a folder with a repository of its own */
  repo: boolean;
  /** a place where secrets are kept */
  secret: boolean;
};
/** `later` — it did not fit the answer: ask again */
export type SourceFolder = { path: string; state: 'ready'; repo: boolean; more: number; items: SourceEntry[] } | { path: string; state: 'failed' | 'later' };
export type SourceFile = {
  path: string; size: number; modified: number; kind: 'text' | 'binary' | 'unknown'; secret: boolean;
  /** the content waits for the word of the member */
  consent: boolean;
  /** the path of a one-time ticket; null while it waits */
  url: string | null;
};
export type SourceFound = { items: { path: string; kind: 'file' | 'folder' | 'link'; secret: boolean }[]; more: boolean };

const SOURCE = /^(?:sandbox|machine:\d{1,10}):(member:\d{1,10}|project:\d{1,10}|global)$/;
const MAX_PATH = 1024;
const MAX_ENTRIES = 1000;
const MAX_FOUND = 200;
const KINDS: readonly string[] = ['file', 'folder', 'link'];

const kindOf = (v: unknown): SourceEntry['kind'] | null => (typeof v === 'string' && KINDS.includes(v) ? (v as SourceEntry['kind']) : null);
const isName = (v: unknown): v is string => typeof v === 'string' && v !== '' && v !== '.' && v !== '..' && v.length <= 255 && !/[/\0]/.test(v);
/** A path inside a source: names one after another, none of them a step up. */
export const isSourcePath = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_PATH && v.split('/').every(isName);

/** The context of a source: `sandbox:project:3` — `project:3`; null — no source. */
export const contextOfSource = (source: string): string | null => SOURCE.exec(source)?.[1] ?? null;

export function decodeSources(v: unknown): SourceRow[] | null {
  if (!isObj(v) || !Array.isArray(v.items)) {
    return null;
  }
  return v.items.slice(0, 50).flatMap((s: unknown): SourceRow[] => {
    if (!isObj(s) || typeof s.id !== 'string' || !SOURCE.test(s.id) || (s.kind !== 'sandbox' && s.kind !== 'machine') || !s.id.startsWith(s.kind + ':')) {
      return [];
    }
    return [{ id: s.id, kind: s.kind, online: s.online === true, ...(s.kind === 'machine' ? { name: str(s.name, 100) ?? '', ...(typeof s.holder === 'string' && s.holder !== '' ? { holder: str(s.holder, 100) ?? '' } : {}) } : {}), ...(s.why === 'offline' || s.why === 'old' ? { why: s.why } : {}), ...(s.edit === true ? { edit: true } : {}) }];
  });
}

function decodeEntry(e: unknown): SourceEntry[] {
  const kind = isObj(e) ? kindOf(e.kind) : null;
  return !isObj(e) || kind === null || !isName(e.name) ? []
    : [{ name: e.name, kind, size: int(e.size, 0) ?? 0, modified: int(e.modified, 0) ?? 0, repo: e.repo === true, secret: e.secret === true }];
}

export function decodeFolders(v: unknown): SourceFolder[] | null {
  if (!isObj(v) || !Array.isArray(v.folders)) {
    return null;
  }
  return v.folders.slice(0, 16).flatMap((f: unknown): SourceFolder[] => {
    if (!isObj(f) || (f.path !== '' && !isSourcePath(f.path))) {
      return [];
    }
    if (f.state === 'failed' || f.state === 'later') {
      return [{ path: f.path, state: f.state }];
    }
    return f.state !== 'ready' || !Array.isArray(f.items) ? []
      : [{ path: f.path, state: 'ready', repo: f.repo === true, more: int(f.more, 0) ?? 0, items: f.items.slice(0, MAX_ENTRIES).flatMap(decodeEntry) }];
  });
}

export function decodeSourceFile(v: unknown): SourceFile | null {
  const size = isObj(v) ? int(v.size, 0) : null;
  if (!isObj(v) || size === null || !isSourcePath(v.path)) {
    return null;
  }
  const url = v.url === null || v.url === undefined ? null : decodeTicket({ url: str(v.url, 200) })?.url;
  if (url === undefined) {
    return null;
  }
  return {
    path: v.path, size, modified: int(v.modified, 0) ?? 0, kind: v.kind === 'text' || v.kind === 'binary' ? v.kind : 'unknown',
    secret: v.secret === true, consent: v.consent === true, url,
  };
}

/** what goes in one `explorer.write`: bytes of the text, and of the request with what is escaped in it */
const ONE_TEXT = 512 * 1024;
const ONE_REQUEST = 1_000_000;
/** a longer one goes by parts (`explorer.parts` in the features), as long as this, bytes */
export const MAX_WRITTEN = 10 * 1024 * 1024;
/** characters of a part: with every one of them escaped it is still below a message */
const PART = 120_000;
const bytesOf = (s: string): number => new TextEncoder().encode(s).length;
export const goesInOne = (text: string): boolean => bytesOf(text) <= ONE_TEXT && bytesOf(JSON.stringify(text)) <= ONE_REQUEST;
/** Whether the server takes the text. */
export const mayBeWritten = (text: string, byParts: boolean): boolean => (byParts ? bytesOf(text) <= MAX_WRITTEN : goesInOne(text));
/** A text in parts; a character of two halves is not cut. */
export function partsOf(text: string): string[] {
  const parts: string[] = [];
  for (let at = 0; at < text.length;) {
    let end = Math.min(text.length, at + PART);
    const last = text.charCodeAt(end - 1);
    if (end < text.length && last >= 0xd800 && last < 0xdc00) {
      end -= 1;
    }
    parts.push(text.slice(at, end));
    at = end;
  }
  return parts;
}

/**
 * What became of a change of a file. `large` — the client of the machine takes no text by parts. `asks` — a place of secrets waits for the word of the member; `changed` — another
 * text lies there; `unkept` — nothing keeps what would be deleted, and nothing was.
 */
const EDITED = ['done', 'asks', 'changed', 'exists', 'repository', 'unkept', 'denied', 'gone', 'large', 'failed'] as const;
export type SourceEdited = { state: (typeof EDITED)[number]; /** of the text that was written */ sha256: string };
export function decodeEdited(v: unknown): SourceEdited | null {
  return !isObj(v) ? null : { state: EDITED.find(s => s === v.state) ?? 'failed', sha256: typeof v.sha256 === 'string' && /^[0-9a-f]{64}$/.test(v.sha256) ? v.sha256 : '' };
}

export function decodeFound(v: unknown): SourceFound | null {
  if (!isObj(v) || !Array.isArray(v.items)) {
    return null;
  }
  return {
    items: v.items.slice(0, MAX_FOUND).flatMap((i: unknown) => {
      const kind = isObj(i) ? kindOf(i.kind) : null;
      return !isObj(i) || kind === null || !isSourcePath(i.path) ? [] : [{ path: i.path, kind, secret: i.secret === true }];
    }),
    more: v.more === true,
  };
}
