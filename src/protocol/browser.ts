// The tabs of the browser of a context in the client app (`browser.*`), checked field by field: the list, how a tab looks,
// and a tab a person acts in. What comes from a page — titles, messages, options — is only ever shown as text.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
// spec: brief/internet.md#управление-вкладкой (main repository)
import { int, isObj, str } from './guard.js';

export type BrowserTabAction = 'close' | 'release';
/** One call of the agent in a tab, or (`human`) what a person did: `who` and `acts`; `ago` — seconds before the list was made. */
export type BrowserStep = { op: string; ago: number; host: string; state: 'running' | 'done' | 'failed'; who?: string; acts?: string[] };
/** `who` — the chat, the job or the daemon by its name, '' — not known here; `watch` — the page may be looked at. */
export type BrowserTabRow = { who: string; profile: string; watch: boolean; steps: BrowserStep[]; id: string; name: string; holder: string; handoff: boolean; idleMinutes: number; url: string; title: string; actions: BrowserTabAction[] };

const ACTIONS: readonly string[] = ['close', 'release'];
const CONTEXT = /^(member:\d{1,10}|global|project:\d{1,10})$/;
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

const words = (v: unknown): string[] => (Array.isArray(v) ? v.slice(0, 12).filter((a: unknown): a is string => typeof a === 'string' && /^[a-z]{1,20}$/.test(a)) : []);

function decodeStep(v: unknown): BrowserStep[] {
  return isObj(v) && typeof v.op === 'string' && /^[a-z]{1,20}$/.test(v.op)
    ? [{ op: v.op, ago: int(v.ago, 0) ?? 0, host: text(v.host, 253), state: v.state === 'running' || v.state === 'failed' ? v.state : 'done', ...(v.op !== 'human' ? {} : { who: text(v.who, 100), acts: words(v.acts) }) }]
    : [];
}

/** A picture of a tab, base64 of a JPEG; null — the page does not draw now. */
export function decodeBrowserShot(v: unknown): { jpeg: string | null; url: string } | null {
  if (!isObj(v)) {
    return null;
  }
  return { jpeg: typeof v.jpeg === 'string' && v.jpeg.length <= 1_000_000 && /^[A-Za-z0-9+/]+={0,2}$/.test(v.jpeg) ? v.jpeg : null, url: text(v.url, 400) };
}

export function decodeBrowserTabs(v: unknown): { context: string; items: BrowserTabRow[]; note: string } | null {
  if (!isObj(v) || typeof v.context !== 'string' || !CONTEXT.test(v.context) || !Array.isArray(v.items)) {
    return null;
  }
  return {
    context: v.context,
    note: text(v.note, 400),
    items: v.items.slice(0, 64).flatMap((i: unknown) => {
      const id = isObj(i) ? str(i.id, 80) : null;
      if (!isObj(i) || id === null) {
        return [];
      }
      return [{
        who: text(i.who, 200), profile: text(i.profile, 32) || 'main', watch: i.watch === true, steps: Array.isArray(i.steps) ? i.steps.slice(-20).flatMap(decodeStep) : [],
        id, name: text(i.name, 80), holder: text(i.holder, 100), handoff: i.handoff === true, idleMinutes: int(i.idleMinutes, 0) ?? 0,
        url: text(i.url, 400), title: text(i.title, 200),
        actions: Array.isArray(i.actions) ? i.actions.filter((a: unknown): a is BrowserTabAction => typeof a === 'string' && ACTIONS.includes(a)) : [],
      }];
    }),
  };
}

export function decodeBrowserTabAct(v: unknown): { ok: boolean; text: string } | null {
  return isObj(v) && typeof v.ok === 'boolean' && typeof v.text === 'string' ? { ok: v.ok, text: v.text.slice(0, 2000) } : null;
}

/** Which tab of which profile of which context. */
export type BrowserAt = { context: string; profile: string; id: string };

/** What a person does in the page; `mods` — Alt 1, Ctrl 2, Meta 4, Shift 8. */
export type BrowserEvent =
  | { type: 'mouse'; kind: 'move' | 'down' | 'up' | 'wheel'; x: number; y: number; button?: 'left' | 'right'; clicks?: number; dx?: number; dy?: number; mods?: number }
  | { type: 'key'; kind: 'down' | 'up'; key: string; code: string; mods: number }
  | { type: 'text'; text: string };

/** What the page asks a person: a dialog, a file, a sign-in of HTTP, a value of a field the browser draws in a window of its own. */
export type BrowserAsk =
  | { kind: 'dialog'; id: string; type: string; message: string; value: string }
  | { kind: 'file'; id: string; multiple: boolean; accept: string }
  | { kind: 'auth'; id: string; origin: string; realm: string }
  | { kind: 'field'; id: string; type: string; label: string; value: string; options: { value: string; text: string; disabled: boolean }[]; min: string; max: string; step: string };
export type BrowserAnswer = { ok: boolean; text?: string; user?: string; password?: string; value?: string };

/** What stands around the picture of a tab. */
export type BrowserLive = {
  url: string; title: string; loading: boolean; crashed: boolean;
  windows: { n: number; url: string; title: string; current: boolean }[];
  viewers: { who: string; control: boolean }[];
  ask: BrowserAsk | null; cursor: string; keyboard: boolean;
  /** what the agent does right now, or null */
  agent: string | null;
  download: { guid: string; name: string; size: number; done: boolean } | null;
};
/** `jpeg` null — the page stands still; `state` null — nothing around it changed; `text` — why the browser gave nothing. */
export type BrowserFrame = { n: number; jpeg: string | null; hash: string; state: BrowserLive | null; text: string };

const FIELDS: readonly string[] = ['select', 'date', 'time', 'datetime-local', 'month', 'week', 'color'];
const CURSOR = /^[a-z-]{1,20}$/;

function decodeAsk(v: unknown): BrowserAsk | null {
  const id = isObj(v) ? text(v.id, 40) : '';
  if (!isObj(v) || id === '') {
    return null;
  }
  switch (v.kind) {
    case 'dialog':
      return { kind: 'dialog', id, type: text(v.type, 20), message: text(v.message, 2000), value: text(v.value, 2000) };
    case 'file':
      return { kind: 'file', id, multiple: v.multiple === true, accept: text(v.accept, 300) };
    case 'auth':
      return { kind: 'auth', id, origin: text(v.origin, 300), realm: text(v.realm, 200) };
    case 'field':
      return typeof v.type !== 'string' || !FIELDS.includes(v.type) ? null : {
        kind: 'field', id, type: v.type, label: text(v.label, 200), value: text(v.value, 40), min: text(v.min, 40), max: text(v.max, 40), step: text(v.step, 20),
        options: (Array.isArray(v.options) ? v.options.slice(0, 200) : []).flatMap((o: unknown) => (isObj(o) && typeof o.value === 'string' ? [{ value: o.value.slice(0, 100), text: text(o.text, 200), disabled: o.disabled === true }] : [])),
      };
    default:
      return null;
  }
}

function decodeLive(v: unknown): BrowserLive | null {
  if (!isObj(v)) {
    return null;
  }
  const d = isObj(v.download) && typeof v.download.guid === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(v.download.guid) ? v.download : null;
  return {
    url: text(v.url, 2000), title: text(v.title, 200), loading: v.loading === true, crashed: v.crashed === true,
    windows: (Array.isArray(v.windows) ? v.windows.slice(0, 8) : []).flatMap((w: unknown) => (isObj(w) && int(w.n, 1) !== null ? [{ n: int(w.n, 1)!, url: text(w.url, 300), title: text(w.title, 100), current: w.current === true }] : [])),
    viewers: (Array.isArray(v.viewers) ? v.viewers.slice(0, 16) : []).flatMap((w: unknown) => (isObj(w) ? [{ who: text(w.who, 100), control: w.control === true }] : [])),
    ask: decodeAsk(v.ask), cursor: typeof v.cursor === 'string' && CURSOR.test(v.cursor) ? v.cursor : 'default', keyboard: v.keyboard === true,
    agent: typeof v.agent === 'string' && /^[a-z]{1,20}$/.test(v.agent) ? v.agent : null,
    download: d === null ? null : { guid: d.guid as string, name: text(d.name, 200), size: int(d.size, 0) ?? 0, done: d.state === 'completed' },
  };
}

export function decodeBrowserFrame(v: unknown): BrowserFrame | null {
  const n = isObj(v) ? int(v.n, 0) : null;
  if (!isObj(v) || n === null) {
    return null;
  }
  return { n, jpeg: typeof v.jpeg === 'string' && v.jpeg.length <= 1_000_000 && /^[A-Za-z0-9+/]+={0,2}$/.test(v.jpeg) ? v.jpeg : null, hash: text(v.hash, 64), state: decodeLive(v.state), text: text(v.text, 400) };
}

export function decodeBrowserCopy(v: unknown): { ok: boolean; text: string; copied: string } | null {
  return isObj(v) && typeof v.ok === 'boolean' ? { ok: v.ok, text: text(v.text, 400), copied: text(v.copied, 100_000) } : null;
}

/** The path a file of a tab goes by once. */
export function decodeBrowserPath(v: unknown): string | null {
  return isObj(v) && typeof v.url === 'string' && v.url.length <= 300 && /^\/api\/app\/files\/[A-Za-z0-9_-]+$/.test(v.url) ? v.url : null;
}
