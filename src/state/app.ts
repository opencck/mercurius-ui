// The state of the client app: the agents it is connected to (several on the desktop), and for each the member and
// the rights, the projects, the chats, a conversation per chat, the layout per project and the sends that wait for a
// receipt. Plain reducers: each returns a new state and leaves the old one as it was.
// spec: brief/client-app.md#протокол-клиентского-приложения (main repository)
// spec: brief/client-app.md#раскладка-панелей (main repository)
// spec: brief/client-app.md#досылка-и-квитанции (main repository) — a send keeps its clientId until its receipt
import type { AppWindowRecord } from '../protocol/windows.js';
import type { AgentSection } from '../protocol/manage.js';
import type { ChatItem, Hello, HistoryPage, Limits, Project, Receipt } from '../protocol/api.js';
import type { Outgoing } from '../protocol/client.js';
import type { State } from '../protocol/connection.js';
import type { ChatEvent, ChatMessage, Notice } from '../protocol/events.js';
import { aroundLoaded, emptyConversation, eventApplied, newerLoaded, pageLoaded, takenBack, type Conversation } from './conversation.js';

export type PendingSend = Outgoing & {
  /** sending — no receipt yet; sent — the receipt came, the message has not shown yet; failed — the server refused it */
  status: 'sending' | 'sent' | 'failed';
  ack: string | null;
  error: string | null;
};

export type LayoutState = { layout: Record<string, unknown> | null; version: number; dropped: string[]; stale: boolean };

export type AgentState = {
  id: string;
  /** what the person calls this agent on the device */
  title: string;
  server: string;
  connection: State;
  detail: string | null;
  /** the agent has answered this connection: what it offers is known, not remembered from the last time */
  greeted: boolean;
  member: { id: number; name: string } | null;
  rights: { agentOwner: boolean };
  limits: Limits | null;
  messengers: string[];
  /** what the server offers beyond the base of the protocol (`app.hello`) */
  features: string[];
  /** how the addresses of runs begin in the messages of this agent */
  runLinks: string[];
  /** how the addresses of the tabs of its browser begin */
  tabLinks: string[];
  /** the sections of the agent this member may manage */
  manage: AgentSection[];
  projects: Record<number, Project>;
  chats: Record<string, ChatItem>;
  /** the lists were read from the agent over this link: a chat or a project that is not there is no more */
  fresh: { chats: boolean; projects: boolean };
  conversations: Record<string, Conversation>;
  /** by project; the key `none` — chats without a project */
  layouts: Record<string, LayoutState>;
  /** by clientId, in the order of sending */
  pending: Record<string, PendingSend>;
  /** the list of chats changed on the server: read it again */
  chatsStale: boolean;
  /** by chat: how many times its choice of model or effort changed since the link — its header reads it again */
  choices: Record<string, number>;
  /** the open nodes of the list of chats: the version last read or written, and whether another device changed them */
  sidebar: { version: number; stale: boolean };
  /** the windows of the app of the member; `stale` — another window or device changed them (spec: brief/client-app.md#окна-приложения) */
  windows: { items: AppWindowRecord[]; loaded: boolean; stale: number };
  /**
   * the projects (`none` — without one) where something ended while nobody looked: a turn, a run of a job. Kept while
   * the app is open; opening the project clears it (spec: brief/client-app.md#отметки-проектов, main repository)
   */
  news: Record<string, true>;
  /** how many times a job the member sees changed since the link: an open list of jobs reads itself again */
  jobs: number;
  /** how many times what a panel of a context shows changed, by `<kind>:<context>`: an open panel reads itself again */
  panels: Record<string, number>;
};

export type ClientState = { agents: Record<string, AgentState>; current: string | null };

/**
 * A record keyed by ids that come from the server (chats, sends): it has no prototype, so `__proto__` or
 * `constructor` is a key like any other and a missing key is never found on the prototype.
 */
export function record<T>(entries: Iterable<readonly [string | number, T]> = []): Record<string, T> {
  const out = Object.create(null) as Record<string, T>;
  for (const [key, value] of entries) {
    out[key] = value;
  }
  return out;
}

/** The value of an own key of a record; undefined — absent. */
export const own = <T>(r: Record<string, T>, key: string): T | undefined => (Object.hasOwn(r, key) ? r[key] : undefined);

const put = <T>(r: Record<string, T>, key: string, value: T): Record<string, T> => record([...Object.entries(r), [key, value] as const]);
const without = <T>(r: Record<string, T>, key: string): Record<string, T> => record(Object.entries(r).filter(([k]) => k !== key));

export const emptyState = (): ClientState => ({ agents: record(), current: null });

export const newAgent = (id: string, server: string, title = ''): AgentState => ({
  id, title, server, connection: 'idle', detail: null, greeted: false, member: null, rights: { agentOwner: false }, limits: null, messengers: [], features: [], runLinks: [], tabLinks: [], manage: [],
  projects: record(), chats: record(), fresh: { chats: false, projects: false }, conversations: record(), layouts: record(), pending: record(), chatsStale: false, choices: record(), sidebar: { version: 0, stale: false },
  windows: { items: [], loaded: false, stale: 0 }, news: {}, jobs: 0, panels: {},
});

/** The key of a layout: its project, and its window when it is not the first one. */
export const layoutKey = (project: number | null, window = 'main'): string =>
  (project === null ? 'none' : String(project)) + (window === 'main' ? '' : '@' + window);

/** The personal chat of a member: the chat of the messenger ws the WebSocket API writes into. */
export const personalChat = (memberId: number): string => `ws:p${memberId}`;

function withAgent(s: ClientState, id: string, change: (a: AgentState) => AgentState): ClientState {
  const agent = own(s.agents, id);
  if (agent === undefined) {
    return s;
  }
  const next = change(agent);
  // nothing changed: the same state, so a view that compares by reference does not draw again
  return next === agent ? s : { ...s, agents: put(s.agents, id, next) };
}

function withConversation(a: AgentState, chat: string, change: (c: Conversation) => Conversation): AgentState {
  const c = own(a.conversations, chat) ?? emptyConversation(chat);
  const next = change(c);
  return next === c ? a : { ...a, conversations: put(a.conversations, chat, next) };
}

/** Sends whose message showed in the chat are done. */
function settle(a: AgentState, chat: string): AgentState {
  const acked = Object.values(a.pending).filter(p => p.chat === chat && p.ack !== null);
  const c = own(a.conversations, chat);
  if (acked.length === 0 || c === undefined) {
    return a;
  }
  const shown = new Set(c.messages.map(m => m.id));
  const done = new Set(acked.filter(p => shown.has(p.ack!)).map(p => p.clientId));
  return done.size === 0 ? a : { ...a, pending: record(Object.entries(a.pending).filter(([k]) => !done.has(k))) };
}

export const agentAdded = (s: ClientState, agent: AgentState): ClientState =>
  ({ agents: put(s.agents, agent.id, agent), current: s.current ?? agent.id });

export function agentRemoved(s: ClientState, id: string): ClientState {
  const agents = without(s.agents, id);
  return { agents, current: s.current === id ? Object.keys(agents)[0] ?? null : s.current };
}

export const agentSelected = (s: ClientState, id: string): ClientState => (own(s.agents, id) === undefined ? s : { ...s, current: id });

export const connectionChanged = (s: ClientState, id: string, connection: State, detail?: string): ClientState =>
  withAgent(s, id, a => ({ ...a, connection, detail: detail ?? null, greeted: connection === 'online' && a.greeted, fresh: connection === 'online' ? a.fresh : { chats: false, projects: false } }));

/** A list came from the agent over this link, not from the device and not after a chat made here. */
export const listRead = (s: ClientState, id: string, list: 'chats' | 'projects'): ClientState =>
  withAgent(s, id, a => (a.fresh[list] ? a : { ...a, fresh: { ...a.fresh, [list]: true } }));

/** A chat of the app that the fresh list does not name was deleted or is closed to the member. A place of a messenger may be read without being listed. */
export const chatGone = (a: AgentState, chat: string): boolean => a.fresh.chats && /^ws:c\d+$/.test(chat) && !Object.hasOwn(a.chats, chat);

/** The name of a chat: its title, a word when it is gone or not listed yet, never its number. */
export const chatWord = (a: AgentState, chat: string): { title: string } | { word: 'chat.gone' | 'chat.unnamed' } => {
  const title = own(a.chats, chat)?.title;
  return title !== undefined ? { title } : { word: chatGone(a, chat) ? 'chat.gone' : 'chat.unnamed' };
};

export const helloReceived = (s: ClientState, id: string, hello: Hello): ClientState =>
  withAgent(s, id, a => ({ ...a, greeted: true, member: hello.member, rights: hello.rights, limits: hello.limits, messengers: hello.messengers, features: hello.features, runLinks: hello.runLinks ?? [], tabLinks: hello.tabLinks ?? [], manage: hello.manage }));

/**
 * What the device kept from the last time, shown before the link is up: the member, the projects, the chats and the
 * last messages of each. A conversation restored here has no page yet (`older` undefined), so the first hello loads
 * the newest page, which replaces it; a kept live message gets a time mark, so that page does not keep it after itself.
 * spec: brief/client-app.md#работа-без-сети (main repository)
 */
export const offlineRestored = (
  s: ClientState, id: string,
  data: { agent: Pick<AgentState, 'member' | 'rights' | 'limits' | 'messengers' | 'features' | 'manage'> | null; projects: Project[]; chats: ChatItem[]; messages: Map<string, ChatMessage[]> },
): ClientState =>
  withAgent(s, id, a => {
    let conversations = a.conversations;
    for (const [chat, messages] of data.messages) {
      if (messages.length > 0 && own(conversations, chat) === undefined) {
        conversations = put(conversations, chat, { ...emptyConversation(chat), messages: messages.map(m => (m.at === null ? { ...m, at: '' } : m)) });
      }
    }
    return {
      ...a,
      ...(data.agent ?? {}),
      projects: data.projects.length > 0 ? record(data.projects.map(p => [p.id, p] as const)) : a.projects,
      chats: data.chats.length > 0 ? record(data.chats.map(c => [c.id, c] as const)) : a.chats,
      conversations,
    };
  });

/** The key of a project in the marks of news. */
const newsKey = (project: number | null): string => (project === null ? 'none' : String(project));
export const hasNews = (a: AgentState, project: number | null): boolean => own(a.news, newsKey(project)) === true;

/** Something ended in a project nobody looks at. */
export const projectNews = (s: ClientState, id: string, project: number | null): ClientState =>
  withAgent(s, id, a => (hasNews(a, project) ? a : { ...a, news: { ...a.news, [newsKey(project)]: true } }));

/** The person opened the project: its mark goes. */
export const projectSeen = (s: ClientState, id: string, project: number | null): ClientState =>
  withAgent(s, id, a => (hasNews(a, project) ? { ...a, news: Object.fromEntries(Object.entries(a.news).filter(([k]) => k !== newsKey(project))) } : a));

export const projectsLoaded = (s: ClientState, id: string, projects: Project[]): ClientState =>
  withAgent(s, id, a => ({ ...a, projects: record(projects.map(p => [p.id, p] as const)) }));

/** The list of chats; a chat that left it takes its conversation and its sends along. */
export const chatsLoaded = (s: ClientState, id: string, chats: ChatItem[]): ClientState =>
  withAgent(s, id, a => {
    // the state of a turn lives in the conversation: kept in the item too, it would come back stale with the next list
    // made from these items
    const byId = record(chats.map(({ card: _card, working: _working, ...c }) => [c.id, c] as const));
    const keep = (chat: string) => Object.hasOwn(byId, chat) || (a.member !== null && chat === personalChat(a.member.id));
    let conversations = record(Object.entries(a.conversations).filter(([chat]) => keep(chat)));
    // spec: brief/client-app.md#ход-ждёт-решения (main repository) — a card asked for before the client came
    for (const c of chats) {
      const known = own(conversations, c.id);
      if (c.card === true && known?.status !== 'waiting') {
        conversations = put(conversations, c.id, { ...(known ?? emptyConversation(c.id)), status: 'waiting' });
      } else if (c.card === false && known?.status === 'waiting') {
        conversations = put(conversations, c.id, { ...known, status: 'idle', since: null });
      }
      // spec: brief/client-app.md#отметки-проектов (main repository) — a turn that began or ended while the link was down
      const now = own(conversations, c.id);
      if (typeof c.working === 'string' && now?.status !== 'working' && now?.status !== 'waiting') {
        const at = Date.parse(c.working);
        conversations = put(conversations, c.id, { ...(now ?? emptyConversation(c.id)), status: 'working', since: Number.isNaN(at) ? null : at });
      } else if (c.working === null && now?.status === 'working') {
        conversations = put(conversations, c.id, { ...now, status: 'idle', since: null });
      }
    }
    return {
      ...a,
      chats: byId,
      conversations,
      pending: record(Object.entries(a.pending).filter(([, p]) => keep(p.chat))),
      chatsStale: false,
    };
  });

/** The member's own marks of a chat changed here (read, pinned) before the list says so. */
export const chatMarked = (s: ClientState, id: string, chat: string, mark: { read?: true; pinned?: boolean }): ClientState =>
  withAgent(s, id, a => {
    const c = own(a.chats, chat);
    if (c === undefined) {
      return a;
    }
    const next = { ...c, ...(mark.read === true ? { unread: 0 } : {}), ...(mark.pinned === undefined ? {} : { pinned: mark.pinned }) };
    return next.unread === c.unread && next.pinned === c.pinned ? a : { ...a, chats: put(a.chats, chat, next) };
  });

/** A message of someone else came into a chat that is not on screen: one more unread, up to 99. */
export const unreadBumped = (s: ClientState, id: string, chat: string): ClientState =>
  withAgent(s, id, a => {
    const c = own(a.chats, chat);
    return c === undefined || c.unread >= 99 ? a : { ...a, chats: put(a.chats, chat, { ...c, unread: c.unread + 1 }) };
  });

/** A page of the history: the newest one (`older` false) replaces what the chat showed; `asked` — the steps of its tail when it was asked for. */
export const pageReceived = (s: ClientState, id: string, chat: string, page: HistoryPage, older: boolean, asked?: ReadonlySet<string>): ClientState =>
  withAgent(s, id, a => settle(withConversation(a, chat, c => pageLoaded(c, page, older, asked)), chat));

/** The page after the row `after` of a chat whose window is away from the end. */
export const newerReceived = (s: ClientState, id: string, chat: string, page: HistoryPage, after: number): ClientState =>
  withAgent(s, id, a => withConversation(a, chat, c => newerLoaded(c, page, after)));

/** The page that ends with a message the window of a chat did not show. */
export const aroundReceived = (s: ClientState, id: string, chat: string, page: HistoryPage): ClientState =>
  withAgent(s, id, a => withConversation(a, chat, c => aroundLoaded(c, page)));

/** An event of a chat, once (AppClient numbers them). */
export const eventReceived = (s: ClientState, id: string, event: ChatEvent, agentName = ''): ClientState =>
  withAgent(s, id, a => settle(withConversation(a, event.chat, c => eventApplied(c, event, agentName, (own(a.chats, event.chat)?.kind ?? 'private') !== 'private')), event.chat));

/** Messages were asked back: `gone` left the chat, the others wait no more. */
export const messagesWithdrawn = (s: ClientState, id: string, chat: string, asked: string[], gone: string[]): ClientState =>
  withAgent(s, id, a => withConversation(a, chat, c => takenBack(c, asked, gone)));

export const noticeReceived = (s: ClientState, id: string, notice: Notice): ClientState =>
  withAgent(s, id, a => {
    if (notice.type === 'chats.changed') {
      return { ...a, chatsStale: true };
    }
    if (notice.type === 'chat.choice') {
      return { ...a, choices: put(a.choices, notice.chat, (own(a.choices, notice.chat) ?? 0) + 1) };
    }
    if (notice.type === 'sidebar.changed') {
      return notice.version > a.sidebar.version ? { ...a, sidebar: { version: notice.version, stale: true } } : a;
    }
    if (notice.type === 'windows.changed') {
      return { ...a, windows: { ...a.windows, stale: a.windows.stale + 1 } };
    }
    if (notice.type === 'panel.changed') {
      const key = notice.kind + ':' + notice.context;
      return { ...a, panels: { ...a.panels, [key]: (a.panels[key] ?? 0) + 1 } };
    }
    if (notice.type === 'projects.changed' || notice.type === 'agent.changed') {
      // the session reads the list again: nothing here to keep
      return a;
    }
    if (notice.type === 'jobs.changed') {
      return { ...a, jobs: a.jobs + 1 };
    }
    const key = layoutKey(notice.project, notice.window);
    const known = own(a.layouts, key);
    if (known !== undefined && known.version >= notice.version) {
      return a;
    }
    // the version of the notice: a view compares it with the version it wrote itself
    return { ...a, layouts: put(a.layouts, key, { ...(known ?? { layout: null, dropped: [] }), version: notice.version, stale: true }) };
  });

/** The open nodes of the list were read or written at this version. */
export const sidebarLoaded = (s: ClientState, id: string, version: number): ClientState =>
  withAgent(s, id, a => ({ ...a, sidebar: { version: Math.max(version, a.sidebar.version), stale: false } }));

export const layoutLoaded = (s: ClientState, id: string, project: number | null, layout: Record<string, unknown>, version: number, dropped: string[] = [], window = 'main'): ClientState =>
  withAgent(s, id, a => ({ ...a, layouts: put(a.layouts, layoutKey(project, window), { layout, version, dropped, stale: false }) }));

/** The windows of the app as the server gave them. */
export const windowsLoaded = (s: ClientState, id: string, items: AppWindowRecord[]): ClientState =>
  withAgent(s, id, a => ({ ...a, windows: { ...a.windows, items, loaded: true } }));

/** A window as this window kept it, before the server answered: the others see it at once. */
export const windowKept = (s: ClientState, id: string, w: AppWindowRecord): ClientState =>
  withAgent(s, id, a => ({ ...a, windows: { ...a.windows, items: a.windows.items.some(o => o.id === w.id) ? a.windows.items.map(o => (o.id === w.id ? w : o)) : [...a.windows.items, w] } }));

export const windowRemoved = (s: ClientState, id: string, window: string): ClientState =>
  withAgent(s, id, a => ({ ...a, windows: { ...a.windows, items: a.windows.items.filter(o => o.id !== window) } }));

// --- sends

export const sendStarted = (s: ClientState, id: string, outgoing: Outgoing): ClientState =>
  withAgent(s, id, a => ({ ...a, pending: put(a.pending, outgoing.clientId, { ...outgoing, status: 'sending', ack: null, error: null }) }));

export const sendAcknowledged = (s: ClientState, id: string, clientId: string, receipt: Receipt): ClientState =>
  withAgent(s, id, a => {
    const p = own(a.pending, clientId);
    if (p === undefined) {
      return a;
    }
    return settle({ ...a, pending: put(a.pending, clientId, { ...p, status: 'sent', ack: receipt.ack, error: null }) }, p.chat);
  });

export const sendFailed = (s: ClientState, id: string, clientId: string, error: string): ClientState =>
  withAgent(s, id, a => {
    const p = own(a.pending, clientId);
    return p === undefined ? a : { ...a, pending: put(a.pending, clientId, { ...p, status: 'failed', error: error.slice(0, 500) }) };
  });

/** The person sends a failed draft again: the same clientId, so the server never makes it twice. */
export const sendRetried = (s: ClientState, id: string, clientId: string): ClientState =>
  withAgent(s, id, a => {
    const p = own(a.pending, clientId);
    return p === undefined ? a : { ...a, pending: put(a.pending, clientId, { ...p, status: 'sending', error: null }) };
  });

export const sendDropped = (s: ClientState, id: string, clientId: string): ClientState =>
  withAgent(s, id, a => {
    return own(a.pending, clientId) === undefined ? a : { ...a, pending: without(a.pending, clientId) };
  });

// --- selectors

/** The chats of a project (null — those without one), the latest message first, archived last. */
export function chatsOf(a: AgentState, project: number | null): ChatItem[] {
  return Object.values(a.chats)
    .filter(c => c.project === project)
    .sort((x, y) => Number(x.archived) - Number(y.archived) || (y.lastMessageAt ?? '').localeCompare(x.lastMessageAt ?? '') || x.title.localeCompare(y.title));
}

export const pendingOf = (a: AgentState, chat: string): PendingSend[] => Object.values(a.pending).filter(p => p.chat === chat);
