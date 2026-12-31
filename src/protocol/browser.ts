// The tabs of the browser of a context in the client app (`browser.tabs`, `browser.tab`, `browser.shot`), checked field by field.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
import { int, isObj, str } from './guard.js';

export type BrowserTabAction = 'close' | 'release';
/** One call of the agent in a tab; `ago` — seconds before the list was made. */
export type BrowserStep = { op: string; ago: number; host: string; state: 'running' | 'done' | 'failed' };
/** `who` — the chat, the job or the daemon by its name, '' — not known here; `watch` — the page may be looked at. */
export type BrowserTabRow = { who: string; profile: string; watch: boolean; steps: BrowserStep[]; id: string; name: string; holder: string; handoff: boolean; idleMinutes: number; url: string; title: string; actions: BrowserTabAction[] };

const ACTIONS: readonly string[] = ['close', 'release'];
const CONTEXT = /^(member:\d{1,10}|global|project:\d{1,10})$/;
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

function decodeStep(v: unknown): BrowserStep[] {
  return isObj(v) && typeof v.op === 'string' && /^[a-z]{1,20}$/.test(v.op)
    ? [{ op: v.op, ago: int(v.ago, 0) ?? 0, host: text(v.host, 253), state: v.state === 'running' || v.state === 'failed' ? v.state : 'done' }]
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
