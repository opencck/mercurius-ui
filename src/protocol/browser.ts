// The tabs of the browser of a context in the client app (`browser.tabs`, `browser.tab`), checked field by field.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
import { int, isObj, str } from './guard.js';

export type BrowserTabAction = 'close' | 'release';
export type BrowserTabRow = { id: string; name: string; holder: string; handoff: boolean; idleMinutes: number; url: string; title: string; actions: BrowserTabAction[] };

const ACTIONS: readonly string[] = ['close', 'release'];
const CONTEXT = /^(member:\d{1,10}|global|project:\d{1,10})$/;
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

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
