// The state of the client app: the agents it is connected to (several on the desktop), and for each the member and
// the rights, the projects, the chats, a conversation per chat, the layout per project and the sends that wait for a
// receipt. Plain reducers: each returns a new state and leaves the old one as it was.
// spec: brief/client-app.md#протокол-клиентского-приложения (main repository)
// spec: brief/client-app.md#раскладка-панелей (main repository)
// spec: brief/client-app.md#досылка-и-квитанции (main repository) — a send keeps its clientId until its receipt
import type { ChatItem, Hello, HistoryPage, Limits, Project, Receipt } from '../protocol/api.js';
import type { Outgoing } from '../protocol/client.js';
import type { State } from '../protocol/connection.js';
import type { ChatEvent, Notice } from '../protocol/events.js';
import { emptyConversation, eventApplied, pageLoaded, type Conversation } from './conversation.js';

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
  member: { id: number; name: string } | null;
  rights: { agentOwner: boolean };
  limits: Limits | null;
  messengers: string[];
  projects: Record<number, Project>;
  chats: Record<string, ChatItem>;
  conversations: Record<string, Conversation>;
  /** by project; the key `none` — chats without a project */
  layouts: Record<string, LayoutState>;
  /** by clientId, in the order of sending */
  pending: Record<string, PendingSend>;
  /** the list of chats changed on the server: read it again */
  chatsStale: boolean;
};

export type ClientState = { agents: Record<string, AgentState>; current: string | null };

export const emptyState = (): ClientState => ({ agents: {}, current: null });

export const newAgent = (id: string, server: string, title = ''): AgentState => ({
  id, title, server, connection: 'idle', detail: null, member: null, rights: { agentOwner: false }, limits: null, messengers: [],
  projects: {}, chats: {}, conversations: {}, layouts: {}, pending: {}, chatsStale: false,
});

export const layoutKey = (project: number | null): string => (project === null ? 'none' : String(project));

/** The personal chat of a member: the chat of the messenger ws the WebSocket API writes into. */
export const personalChat = (memberId: number): string => `ws:p${memberId}`;

function withAgent(s: ClientState, id: string, change: (a: AgentState) => AgentState): ClientState {
  const agent = s.agents[id];
  const next = agent === undefined ? agent : change(agent);
  // nothing changed: the same state, so a view that compares by reference does not draw again
  return agent === undefined || next === agent || next === undefined ? s : { ...s, agents: { ...s.agents, [id]: next } };
}

function withConversation(a: AgentState, chat: string, change: (c: Conversation) => Conversation): AgentState {
  const c = a.conversations[chat] ?? emptyConversation(chat);
  const next = change(c);
  return next === c ? a : { ...a, conversations: { ...a.conversations, [chat]: next } };
}

/** Sends whose message showed in the chat are done. */
function settle(a: AgentState, chat: string): AgentState {
  const c = a.conversations[chat];
  if (c === undefined) {
    return a;
  }
  const shown = new Set(c.messages.map(m => m.id));
  const done = Object.values(a.pending).filter(p => p.chat === chat && p.ack !== null && shown.has(p.ack));
  if (done.length === 0) {
    return a;
  }
  const pending = { ...a.pending };
  for (const p of done) {
    delete pending[p.clientId];
  }
  return { ...a, pending };
}

export const agentAdded = (s: ClientState, agent: AgentState): ClientState =>
  ({ agents: { ...s.agents, [agent.id]: agent }, current: s.current ?? agent.id });

export function agentRemoved(s: ClientState, id: string): ClientState {
  const agents = { ...s.agents };
  delete agents[id];
  return { agents, current: s.current === id ? Object.keys(agents)[0] ?? null : s.current };
}

export const agentSelected = (s: ClientState, id: string): ClientState => (s.agents[id] === undefined ? s : { ...s, current: id });

export const connectionChanged = (s: ClientState, id: string, connection: State, detail?: string): ClientState =>
  withAgent(s, id, a => ({ ...a, connection, detail: detail ?? null }));

export const helloReceived = (s: ClientState, id: string, hello: Hello): ClientState =>
  withAgent(s, id, a => ({ ...a, member: hello.member, rights: hello.rights, limits: hello.limits, messengers: hello.messengers }));

export const projectsLoaded = (s: ClientState, id: string, projects: Project[]): ClientState =>
  withAgent(s, id, a => ({ ...a, projects: Object.fromEntries(projects.map(p => [p.id, p])) }));

/** The list of chats; a chat that left it takes its conversation and its sends along. */
export const chatsLoaded = (s: ClientState, id: string, chats: ChatItem[]): ClientState =>
  withAgent(s, id, a => {
    const byId = Object.fromEntries(chats.map(c => [c.id, c]));
    const keep = (chat: string) => byId[chat] !== undefined || (a.member !== null && chat === personalChat(a.member.id));
    return {
      ...a,
      chats: byId,
      conversations: Object.fromEntries(Object.entries(a.conversations).filter(([chat]) => keep(chat))),
      pending: Object.fromEntries(Object.entries(a.pending).filter(([, p]) => keep(p.chat))),
      chatsStale: false,
    };
  });

/** A page of the history: the newest one (`older` false) replaces what the chat showed. */
export const pageReceived = (s: ClientState, id: string, chat: string, page: HistoryPage, older: boolean): ClientState =>
  withAgent(s, id, a => settle(withConversation(a, chat, c => pageLoaded(c, page, older)), chat));

/** An event of a chat, once (AppClient numbers them). */
export const eventReceived = (s: ClientState, id: string, event: ChatEvent, agentName = ''): ClientState =>
  withAgent(s, id, a => settle(withConversation(a, event.chat, c => eventApplied(c, event, agentName)), event.chat));

export const noticeReceived = (s: ClientState, id: string, notice: Notice): ClientState =>
  withAgent(s, id, a => {
    if (notice.type === 'chats.changed') {
      return { ...a, chatsStale: true };
    }
    const key = layoutKey(notice.project);
    const known = a.layouts[key];
    if (known !== undefined && known.version >= notice.version) {
      return a;
    }
    return { ...a, layouts: { ...a.layouts, [key]: { ...(known ?? { layout: null, version: 0, dropped: [] }), stale: true } } };
  });

export const layoutLoaded = (s: ClientState, id: string, project: number | null, layout: Record<string, unknown>, version: number, dropped: string[] = []): ClientState =>
  withAgent(s, id, a => ({ ...a, layouts: { ...a.layouts, [layoutKey(project)]: { layout, version, dropped, stale: false } } }));

// --- sends

export const sendStarted = (s: ClientState, id: string, outgoing: Outgoing): ClientState =>
  withAgent(s, id, a => ({ ...a, pending: { ...a.pending, [outgoing.clientId]: { ...outgoing, status: 'sending', ack: null, error: null } } }));

export const sendAcknowledged = (s: ClientState, id: string, clientId: string, receipt: Receipt): ClientState =>
  withAgent(s, id, a => {
    const p = a.pending[clientId];
    if (p === undefined) {
      return a;
    }
    return settle({ ...a, pending: { ...a.pending, [clientId]: { ...p, status: 'sent', ack: receipt.ack, error: null } } }, p.chat);
  });

export const sendFailed = (s: ClientState, id: string, clientId: string, error: string): ClientState =>
  withAgent(s, id, a => {
    const p = a.pending[clientId];
    return p === undefined ? a : { ...a, pending: { ...a.pending, [clientId]: { ...p, status: 'failed', error: error.slice(0, 500) } } };
  });

/** The person sends a failed draft again: the same clientId, so the server never makes it twice. */
export const sendRetried = (s: ClientState, id: string, clientId: string): ClientState =>
  withAgent(s, id, a => {
    const p = a.pending[clientId];
    return p === undefined ? a : { ...a, pending: { ...a.pending, [clientId]: { ...p, status: 'sending', error: null } } };
  });

export const sendDropped = (s: ClientState, id: string, clientId: string): ClientState =>
  withAgent(s, id, a => {
    if (a.pending[clientId] === undefined) {
      return a;
    }
    const pending = { ...a.pending };
    delete pending[clientId];
    return { ...a, pending };
  });

// --- selectors

/** The chats of a project (null — those without one), the latest message first, archived last. */
export function chatsOf(a: AgentState, project: number | null): ChatItem[] {
  return Object.values(a.chats)
    .filter(c => c.project === project)
    .sort((x, y) => Number(x.archived) - Number(y.archived) || (y.lastMessageAt ?? '').localeCompare(x.lastMessageAt ?? '') || x.title.localeCompare(y.title));
}

export const pendingOf = (a: AgentState, chat: string): PendingSend[] => Object.values(a.pending).filter(p => p.chat === chat);
