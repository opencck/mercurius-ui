// Work without the network: what the person saw last stays on the device and shows before the link is up — the
// member and the rights, the projects, the list of chats, the last messages of each chat that was opened — and what
// they sent without the link waits in a queue and goes, in order and with its own clientId, once the link is up
// again. The carrier keeps it (IndexedDB in the browser; encrypted by the system on the desktop) and wipes it on sign
// out and when the device is refused.
// spec: brief/client-app.md#работа-без-сети (main repository)
import type { ChatItem, Project } from '../protocol/api.js';
import type { Outgoing } from '../protocol/client.js';
import type { ChatMessage } from '../protocol/events.js';
import { mayCarrySecret } from '../protocol/manage.js';
import type { AgentState } from '../state/app.js';

/** The carrier's store of plain values by key (structured clone or JSON). */
export interface OfflineStore {
  /** every key with its value */
  readAll(): Promise<Map<string, unknown>>;
  write(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  clear(): Promise<void>;
}

/** the last messages of a chat kept on the device */
export const OFFLINE_MESSAGES = 200;
/** a store that grew past this many chats keeps none of the rest */
const MAX_CHATS = 200;
/** at most this many sends wait in the queue on the device */
const MAX_QUEUE = 100;

export const KEY_AGENT = 'agent';
export const KEY_PROJECTS = 'projects';
export const KEY_CHATS = 'chats';
export const KEY_QUEUE = 'queue';
const CHAT_PREFIX = 'chat:';

/** what the member is, as the last hello said */
export type KnownAgent = Pick<AgentState, 'member' | 'rights' | 'limits' | 'messengers' | 'features' | 'manage'>;

export type OfflineData = {
  agent: KnownAgent | null;
  projects: Project[];
  chats: ChatItem[];
  /** by chat */
  messages: Map<string, ChatMessage[]>;
  queue: Queued[];
  /** every chat the store holds messages of, also past the bound of reading */
  stored: string[];
};

/** a send waiting on the device, with the time it was first queued (ms) */
export type Queued = Outgoing & { at: number; error?: string };
/**
 * a send queued longer ago than this is not sent on its own: the server knows a repeat for a day and not across its
 * restart, so an old one might go twice; it shows as not sent, and the person sends it again or drops it
 */
export const QUEUE_FRESH = 60 * 60 * 1000;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const objects = <T>(v: unknown, check: (o: Record<string, unknown>) => boolean, max: number): T[] =>
  (Array.isArray(v) ? v.slice(0, max).filter((o): o is Record<string, unknown> => isObject(o) && check(o)) as T[] : []);

const isAgent = (o: unknown): o is KnownAgent => isObject(o) && Array.isArray(o.features) && Array.isArray(o.manage) && isObject(o.rights)
  && (o.member === null || (isObject(o.member) && typeof o.member.id === 'number'));
const isChat = (o: Record<string, unknown>): boolean => typeof o.id === 'string' && typeof o.title === 'string' && typeof o.kind === 'string';
const isProject = (o: Record<string, unknown>): boolean => typeof o.id === 'number' && typeof o.name === 'string';
const isMessage = (o: Record<string, unknown>): boolean => typeof o.id === 'string' && typeof o.text === 'string' && typeof o.author === 'string' && Array.isArray(o.files) && Array.isArray(o.buttons);
const isOutgoing = (o: Record<string, unknown>): boolean => typeof o.chat === 'string' && typeof o.text === 'string' && typeof o.clientId === 'string' && typeof o.at === 'number';

/**
 * What the device kept, read back with a check of its shape: the data is this client's own, but an older client or a
 * broken store must not break the start — what does not fit is left out.
 */
export async function readOffline(store: OfflineStore): Promise<OfflineData> {
  let all: Map<string, unknown>;
  try {
    all = await store.readAll();
  } catch {
    all = new Map();
  }
  const messages = new Map<string, ChatMessage[]>();
  const stored: string[] = [];
  for (const [key, value] of all) {
    if (!key.startsWith(CHAT_PREFIX)) {
      continue;
    }
    stored.push(key.slice(CHAT_PREFIX.length));
    if (messages.size < MAX_CHATS) {
      messages.set(key.slice(CHAT_PREFIX.length), objects<ChatMessage>(value, isMessage, OFFLINE_MESSAGES));
    }
  }
  const agent = all.get(KEY_AGENT);
  return {
    agent: isAgent(agent) ? agent : null,
    projects: objects<Project>(all.get(KEY_PROJECTS), isProject, 1000),
    chats: objects<ChatItem>(all.get(KEY_CHATS), isChat, 1000),
    messages,
    queue: objects<Queued>(all.get(KEY_QUEUE), isOutgoing, MAX_QUEUE),
    stored,
  };
}

/**
 * Writes what changed since the last write: the state is made of new objects only where something changed, so a
 * reference that is the same is the same data. A failed write is dropped — the next change writes again. `kept` —
 * the chats the store already holds, so one that left the list is removed even if nothing new came into it;
 * `queued` — the sends read back, so they keep the time they were first queued.
 */
export function offlineWriter(store: OfflineStore, kept: Iterable<string> = [], queued: Iterable<Queued> = [], now: () => number = Date.now): (a: AgentState) => Promise<void> {
  const since = new Map<string, number>([...queued].map(q => [q.clientId, q.at]));
  let known = '';
  let projects: unknown = null;
  let chats: unknown = null;
  let pending: unknown = null;
  /** the chats whose messages are in the store, with what was written; those read back count too */
  const written = new Map<string, unknown>([...kept].map(chat => [chat, null]));

  return async (a: AgentState): Promise<void> => {
    const jobs: Promise<void>[] = [];
    const put = (key: string, value: unknown): void => {
      jobs.push(store.write(key, value).catch(() => undefined));
    };
    if (a.member !== null) {
      const next: KnownAgent = { member: a.member, rights: a.rights, limits: a.limits, messengers: a.messengers, features: a.features, manage: a.manage };
      const json = JSON.stringify(next);
      if (json !== known) {
        known = json;
        put(KEY_AGENT, next);
      }
    }
    if (a.projects !== projects) {
      projects = a.projects;
      put(KEY_PROJECTS, Object.values(a.projects));
    }
    if (a.chats !== chats) {
      chats = a.chats;
      put(KEY_CHATS, Object.values(a.chats));
    }
    if (a.pending !== pending) {
      pending = a.pending;
      // a send with a secret is never kept on the device; the receipt of a sent one ends its wait here too; a refused
      // one stays until the person sends it again or drops it
      const queue = Object.values(a.pending)
        .filter(p => p.status !== 'sent' && !mayCarrySecret(p.text))
        .slice(0, MAX_QUEUE)
        .map(({ chat, text, clientId, files, replyTo, status, error }): Queued => {
          const at = since.get(clientId) ?? now();
          return {
            chat, text, clientId, at, ...(files === undefined ? {} : { files }), ...(replyTo === undefined ? {} : { replyTo }),
            ...(status === 'failed' ? { error: error ?? '' } : {}),
          };
        });
      since.clear();
      for (const q of queue) {
        since.set(q.clientId, q.at);
      }
      put(KEY_QUEUE, queue);
    }
    for (const [chat, c] of Object.entries(a.conversations)) {
      // a window away from the end shows the middle of the history: what is kept stays the last messages
      if (c.messages.length === 0 || c.newer !== null || written.get(chat) === c.messages || (!written.has(chat) && written.size >= MAX_CHATS)) {
        continue;
      }
      written.set(chat, c.messages);
      // the bytes of files are not kept: only what the message says of them
      put(CHAT_PREFIX + chat, c.messages.slice(-OFFLINE_MESSAGES));
    }
    for (const chat of [...written.keys()]) {
      if (!Object.hasOwn(a.conversations, chat)) {
        // the chat left the list (deleted, no access): what was kept of it goes too
        written.delete(chat);
        jobs.push(store.remove(CHAT_PREFIX + chat).catch(() => undefined));
      }
    }
    await Promise.all(jobs);
  };
}

/** A store in memory: for tests and stories, and a carrier that keeps nothing between starts. */
export function memoryOfflineStore(seed: Iterable<[string, unknown]> = []): OfflineStore & { readonly data: Map<string, unknown> } {
  const data = new Map<string, unknown>(seed);
  return {
    data,
    readAll: () => Promise.resolve(new Map(data)),
    write: (key, value) => {
      data.set(key, structuredClone(value));
      return Promise.resolve();
    },
    remove: (key) => {
      data.delete(key);
      return Promise.resolve();
    },
    clear: () => {
      data.clear();
      return Promise.resolve();
    },
  };
}
