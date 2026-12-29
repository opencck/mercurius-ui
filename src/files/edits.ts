// The texts a person is changing: kept in the memory of the window until they are saved, whatever tab is on screen, and
// never written to the device — a text may hold a secret. A file is written only over the one the person began with:
// its sum goes along, and what somebody else wrote meanwhile is not lost.
// spec: brief/client-app.md#правка-файлов (main repository)
import { formatOf, linesOf } from '@opencck/mercurius-editor';
import { shallowRef, type ShallowRef } from 'vue';
import { holdUnsaved } from '../app/guards.js';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import { filePaneOf } from '../panes/panes.js';
import './words.js';

export type Format = { eol: '\n' | '\r\n' | '\r'; bom: boolean };
/** a text as it lies on the disk */
export type Began = { lines: readonly string[]; format: Format; sum: string; /** a place of secrets the person agreed to see */ consent: boolean };
export type Edit = Began & {
  /** the text of now */
  now: readonly string[];
  /** the sum of what lies there now, when it is not what the person began with; null — the same as far as is known */
  other: string | null;
  /** the file is there no more */
  gone: boolean;
  saving: boolean;
  /** why the last saving did not work */
  error: string;
};

export interface Edits {
  readonly all: Readonly<ShallowRef<ReadonlyMap<string, Edit>>>;
  of(source: string, path: string): Edit | undefined;
  /** the text of now; the same as it was — there is nothing to save */
  change(source: string, path: string, now: readonly string[], began: Began): void;
  /** what was read from the disk: null — the file is not there */
  seen(source: string, path: string, sum: string | null): void;
  /** `over` — the person saw that the file is another one, and writes over it. What lies there now; null — it was not
   *  written. `written` hears of it before the edit is gone: else the old text would be on the screen for a moment. */
  save(source: string, path: string, over?: boolean, written?: (lies: Began) => void): Promise<Began | null>;
  drop(source: string, path: string): void;
  /** what got another name last: the tabs of its files go along */
  readonly renamed: Readonly<ShallowRef<{ source: string; from: string; to: string } | null>>;
  /** a file or a folder has another name */
  moved(source: string, from: string, to: string): void;
}

/** the bounds of the server: the text, and the whole request with what is escaped in it, bytes */
const MAX_BYTES = 512 * 1024;
const MAX_REQUEST = 1_000_000;
const sizeOf = (s: string): number => new TextEncoder().encode(s).length;
const keyOf = (source: string, path: string): string => source + '\n' + path;
const sameLines = (a: readonly string[], b: readonly string[]): boolean => a === b || (a.length === b.length && a.every((l, i) => l === b[i]));
export const textFrom = (lines: readonly string[], f: Format): string => (f.bom ? '\ufeff' : '') + lines.join(f.eol);

/** null — this page may not count sums: it did not come over a safe connection */
export async function sumOf(bytes: Uint8Array): Promise<string | null> {
  const subtle = (globalThis.crypto as Crypto | undefined)?.subtle;
  return subtle === undefined ? null : [...new Uint8Array(await subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>))].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** What a file is to be saved over; null — put together from its lines it would be another one (its line breaks differ, or it is not quite UTF-8). */
export async function beganOf(bytes: Uint8Array, consent: boolean): Promise<Began | null> {
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  const { eol, bom } = formatOf(text);
  const [sum, lines] = [await sumOf(bytes), linesOf(text)];
  if (eol === null || sum === null || await sumOf(new TextEncoder().encode(textFrom(lines, { eol, bom }))) !== sum) {
    return null;
  }
  return { lines, format: { eol, bom }, sum, consent };
}

function createEdits(session: Session): Edits {
  const all = shallowRef<ReadonlyMap<string, Edit>>(new Map());
  const renamed = shallowRef<{ source: string; from: string; to: string } | null>(null);
  const set = (key: string, edit: Edit | null): void => {
    const next = new Map(all.value);
    if (edit === null) {
      next.delete(key);
    } else {
      next.set(key, edit);
    }
    all.value = next;
  };
  return {
    all, renamed,
    of: (source, path) => all.value.get(keyOf(source, path)),
    change(source, path, now, began) {
      const key = keyOf(source, path);
      const was = all.value.get(key);
      const from = was ?? began;
      if (was?.saving !== true && was?.other == null && was?.gone !== true && sameLines(now, from.lines)) {
        if (was !== undefined) {
          set(key, null);
        }
        return;
      }
      set(key, { ...(was ?? { ...began, other: null, gone: false, saving: false, error: '' }), now });
    },
    seen(source, path, sum) {
      const key = keyOf(source, path);
      const was = all.value.get(key);
      if (was === undefined || was.saving) {
        return;
      }
      const other = sum === null || sum === was.sum ? null : sum;
      if (other !== was.other || (sum === null) !== was.gone) {
        set(key, { ...was, other, gone: sum === null });
      }
    },
    async save(source, path, over = false, told = undefined) {
      const key = keyOf(source, path);
      const was = all.value.get(key);
      if (was === undefined || was.saving || (!over && (was.other !== null || was.gone))) {
        return null;
      }
      const written = was.now;
      const text = textFrom(written, was.format);
      if (sizeOf(text) > MAX_BYTES || sizeOf(JSON.stringify(text)) > MAX_REQUEST) {
        set(key, { ...was, error: t('files.tooBig') });
        return null;
      }
      set(key, { ...was, saving: true, error: '' });
      const got = await session.explorerWrite(source, path, text, !over ? was.sum : was.gone ? '' : was.other ?? was.sum, was.consent);
      const now = all.value.get(key);
      const lies: Began | null = 'error' in got || got.state !== 'done' || got.sha256 === '' ? null : { lines: written, format: was.format, sum: got.sha256, consent: was.consent };
      if (lies !== null) {
        told?.(lies);
      }
      if (now === undefined) {
        return lies;
      }
      if ('error' in got) {
        set(key, { ...now, saving: false, error: got.error });
        return null;
      }
      if (lies !== null) {
        // what was typed while it was written waits for the next saving
        set(key, sameLines(now.now, written) ? null : { ...now, ...lies, other: null, gone: false, saving: false, error: '' });
        return lies;
      }
      set(key, { ...now, saving: false, gone: got.state === 'gone', error: got.state === 'gone' ? '' : t('files.did.' + got.state) });
      return null;
    },
    drop: (source, path) => {
      set(keyOf(source, path), null);
    },
    moved(source, from, to) {
      const [a, b] = [keyOf(source, from), keyOf(source, to)];
      if ([...all.value.keys()].some(k => k === a || k.startsWith(a + '/'))) {
        all.value = new Map([...all.value].map(([k, e]) => [k === a ? b : k.startsWith(a + '/') ? b + k.slice(a.length) : k, e]));
      }
      renamed.value = { source, from, to };
    },
  };
}

const kept = new WeakMap<object, Map<number, Edits>>();
/** The unsaved texts of the member on this session: another one who signs in sees none of them. */
function held(session: Session): Edits {
  const edits = createEdits(session);
  holdUnsaved(() => edits.all.value.size > 0);
  return edits;
}
export function editsOf(session: Session): Edits {
  let of = kept.get(session);
  if (of === undefined) {
    kept.set(session, of = new Map<number, Edits>());
  }
  const member = session.agent.value.member?.id ?? 0;
  let at = of.get(member);
  if (at === undefined) {
    of.set(member, at = held(session));
  }
  return at;
}

export function unsavedOf(session: Session, pane: string | null | undefined): Edit | undefined {
  const file = filePaneOf(pane);
  return file === null || file.view !== 'text' ? undefined : editsOf(session).of(file.source, file.path);
}
