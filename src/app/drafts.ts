// Drafts of the input, one per chat, kept on the device: a chat left mid-sentence shows the text again, also after a
// restart. Bounded: up to 100 chats (the oldest goes) and 16 000 characters each. Never sent anywhere.
// spec: brief/client-app.md#вид-чат (main repository) — черновик на чат
import { mayCarrySecret } from '../protocol/manage.js';
import { defaultStorage, type SettingsStorage } from '../settings/index.js';
import { HISTORY_KEY } from './history.js';
import { PLACE_KEY } from './place.js';
import { FILES_KEY } from '../files/explorer.js';

export const DRAFTS_KEY = 'mercurius.drafts';
const MAX_DRAFTS = 100;
export const MAX_DRAFT = 16_000;

export interface Drafts {
  get(chat: string): string;
  /** an empty text removes the draft */
  set(chat: string, text: string): void;
}

function read(storage: SettingsStorage): Map<string, string> {
  try {
    const v: unknown = JSON.parse(storage.get(DRAFTS_KEY) ?? '[]');
    if (!Array.isArray(v)) {
      return new Map();
    }
    const pairs = v.filter((p): p is [string, string] => Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string');
    return new Map(pairs.slice(-MAX_DRAFTS).map(([k, t]) => [k, t.slice(0, MAX_DRAFT)]));
  } catch {
    return new Map();
  }
}

/**
 * Forgets every draft, the input history of the consoles, the place shown and the open folders on the device: on signing out, so the next person on it
 * does not read them.
 */
export function clearDrafts(storage: SettingsStorage = defaultStorage()): void {
  storage.set(DRAFTS_KEY, '[]');
  storage.set(HISTORY_KEY, '[]');
  storage.set(PLACE_KEY, 'null');
  storage.set(FILES_KEY, '{}');
}

export function createDrafts(storage: SettingsStorage = defaultStorage()): Drafts {
  const drafts = read(storage);
  return {
    get: chat => drafts.get(chat) ?? '',
    set(chat, text) {
      drafts.delete(chat);
      // a command that may carry a secret is not written to the storage of the device
      if (text !== '' && !mayCarrySecret(text)) {
        drafts.set(chat, text.slice(0, MAX_DRAFT));
      }
      while (drafts.size > MAX_DRAFTS) {
        drafts.delete(drafts.keys().next().value as string);
      }
      storage.set(DRAFTS_KEY, JSON.stringify([...drafts.entries()]));
    },
  };
}
