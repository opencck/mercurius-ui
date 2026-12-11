// What was typed into a console, per chat, on the device: the arrows bring it back, as in a terminal. Bounded: 100
// entries per chat, 50 chats (the oldest goes), 4000 characters an entry; cleared on signing out with the drafts.
// spec: brief/client-app.md#вид-консоль (main repository) — история ввода стрелками
import { mayCarrySecret } from '../protocol/manage.js';
import { defaultStorage, type SettingsStorage } from '../settings/index.js';

export const HISTORY_KEY = 'mercurius.history';
const MAX_CHATS = 50;
const MAX_ENTRIES = 100;
const MAX_ENTRY = 4000;

export interface InputHistory {
  /** oldest first */
  of(chat: string): string[];
  add(chat: string, text: string): void;
}

function read(storage: SettingsStorage): Map<string, string[]> {
  try {
    const v: unknown = JSON.parse(storage.get(HISTORY_KEY) ?? '[]');
    if (!Array.isArray(v)) {
      return new Map();
    }
    const out = new Map<string, string[]>();
    for (const p of v.slice(-MAX_CHATS)) {
      if (Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && Array.isArray(p[1])) {
        out.set(p[0], (p[1] as unknown[]).filter((x): x is string => typeof x === 'string').slice(-MAX_ENTRIES).map(x => x.slice(0, MAX_ENTRY)));
      }
    }
    return out;
  } catch {
    return new Map();
  }
}

export function createInputHistory(storage: SettingsStorage = defaultStorage()): InputHistory {
  const all = read(storage);
  return {
    of: chat => all.get(chat) ?? [],
    add(chat, text) {
      const entry = text.trim().slice(0, MAX_ENTRY);
      // a command that may carry a secret is not kept on the device
      if (entry === '' || mayCarrySecret(entry)) {
        return;
      }
      // the same as the last one is not kept twice; the chat used now is the newest
      const list = (all.get(chat) ?? []).filter((x, i, a) => !(i === a.length - 1 && x === entry));
      all.delete(chat);
      all.set(chat, [...list, entry].slice(-MAX_ENTRIES));
      while (all.size > MAX_CHATS) {
        all.delete(all.keys().next().value as string);
      }
      storage.set(HISTORY_KEY, JSON.stringify([...all.entries()]));
    },
  };
}

/**
 * Walks the history of a chat with the arrows: up — older, down — newer, past the newest — back to what was being
 * typed. `step` gives the text to show, or null when there is nowhere to go.
 */
export function historyWalker(entries: () => string[]) {
  let at: number | null = null;
  let typed = '';
  return {
    step(direction: 'up' | 'down', current: string): string | null {
      const list = entries();
      if (direction === 'up') {
        if (list.length === 0 || at === 0) {
          return null;
        }
        if (at === null) {
          typed = current;
          at = list.length;
        }
        at -= 1;
        return list[at]!;
      }
      if (at === null) {
        return null;
      }
      at += 1;
      if (at >= list.length) {
        at = null;
        return typed;
      }
      return list[at]!;
    },
    reset(): void {
      at = null;
      typed = '';
    },
    /** an entry of the history is on screen */
    walking: (): boolean => at !== null,
  };
}
