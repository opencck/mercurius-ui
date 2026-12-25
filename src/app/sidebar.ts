// What the sidebar of the chat view shows: the pinned chats first, then chats without a project, then each project
// with its chats (the member's own, shared, places of messengers); archived ones apart, at the end of their group.
// Search by the title of a chat or the name of its project. The groups are nodes of a tree: a project and its archive
// are folded unless the member opened them, the chats without a project are open unless the member folded them; the
// project of the chat on screen and everything a search found are shown open without changing the choice. Pure: the
// component only draws it.
// spec: brief/client-app.md#вид-чат (main repository) — слева проекты и их чаты, дерево проектов
// ref: references/hermes-agent/apps/desktop/src/store/layout.ts@e96221fa:L162-L186 ($sidebarWorkspaceNodeOpen) — явный выбор на узел, узел без записи берёт умолчание
import { matchesParts } from '../chat/model-filter.js';
import type { ChatItem } from '../protocol/index.js';
import { hasNews, own, personalChat, type AgentState } from '../state/index.js';

/** private — the member's own chat of the app, shared — a group chat of a project, telegram/slack — a place */
export type ChatMark = 'personal' | 'private' | 'shared' | 'telegram' | 'slack' | 'place';

/** A node of the tree: the chats without a project, a project, the archive of either. */
export type NodeKey = 'none' | `project:${number}` | `archive:${'none' | number}`;
/** The member's explicit choices by node; a node without one takes its default. */
export type Nodes = Readonly<Record<string, boolean>>;

/** `asks` — its turn waits for a decision of a person: shown instead of the work */
export type SidebarChat = { chat: ChatItem; mark: ChatMark; working: boolean; asks: boolean };
export type SidebarGroup = {
  project: number | null;
  name: string;
  key: NodeKey;
  chats: SidebarChat[];
  archived: SidebarChat[];
  /** the chats are shown */
  open: boolean;
  /** the archived chats are shown */
  archiveOpen: boolean;
  /** what a folded group tells without opening it */
  summary: { chats: number; unread: number; working: boolean; asks: boolean };
};
export type Sidebar = { pinned: SidebarChat[]; groups: SidebarGroup[]; empty: boolean };

/** the mark of a kind of chat, the same in the list of chats and on the consoles */
export const MARK_ICONS: Record<ChatMark, string> = {
  personal: 'i-lucide-bot',
  private: 'i-lucide-message-circle',
  shared: 'i-lucide-users',
  telegram: 'i-lucide-send',
  slack: 'i-lucide-slack',
  place: 'i-lucide-hash',
};

export function markOf(c: ChatItem): ChatMark {
  if (c.kind === 'place') {
    return c.messenger === 'telegram' || c.messenger === 'slack' ? c.messenger : 'place';
  }
  return c.kind === 'shared' ? 'shared' : 'private';
}

export const nodeOf = (project: number | null): NodeKey => (project === null ? 'none' : `project:${project}`);
export const archiveNodeOf = (project: number | null): NodeKey => `archive:${project ?? 'none'}`;

/** Whether a node is open: the member's choice, else the chats without a project open and the rest folded. */
export const isOpen = (nodes: Nodes, key: NodeKey): boolean => (Object.hasOwn(nodes, key) ? nodes[key] === true : key === 'none');

/** a hand: the agent asks the person for a decision */
export const ASKS_ICON = 'i-lucide-hand';

const byRecent = (a: SidebarChat, b: SidebarChat): number =>
  (b.chat.lastMessageAt ?? '').localeCompare(a.chat.lastMessageAt ?? '') || a.chat.title.localeCompare(b.chat.title);

export function projectName(agent: AgentState, project: number): string {
  return own(agent.projects, String(project))?.name ?? '#' + String(project);
}

const newGroup = (project: number | null, name: string): SidebarGroup => ({
  project, name, key: nodeOf(project), chats: [], archived: [], open: false, archiveOpen: false, summary: { chats: 0, unread: 0, working: false, asks: false },
});

/**
 * @param nodes the member's open and folded nodes
 * @param active the chat on screen: its group is shown open
 */
export function sidebarOf(agent: AgentState, query = '', nodes: Nodes = {}, active: string | null = null): Sidebar {
  const q = query.trim();
  const personal = agent.member === null ? null : personalChat(agent.member.id);
  const pinned: SidebarChat[] = [];
  const groups = new Map<number | null, SidebarGroup>();
  // projects the member sees, even without chats, so a new chat can start there
  for (const p of Object.values(agent.projects)) {
    groups.set(p.id, newGroup(p.id, p.name));
  }
  let any = false;
  let activeGroup: number | null | undefined;
  let activeArchived = false;
  for (const chat of Object.values(agent.chats)) {
    if (chat.id === personal) {
      continue;
    }
    any = true;
    const group = groups.get(chat.project) ?? newGroup(chat.project, chat.project === null ? '' : projectName(agent, chat.project));
    groups.set(chat.project, group);
    const status = own(agent.conversations, chat.id)?.status;
    const working = status === 'working';
    const asks = status === 'waiting';
    if (!chat.archived) {
      group.summary.chats += 1;
      group.summary.unread += chat.unread;
      group.summary.working ||= working;
      group.summary.asks ||= asks;
    }
    if (!matchesParts(q, `${chat.title} ${group.name}`)) {
      continue;
    }
    if (chat.id === active) {
      activeGroup = chat.project;
      activeArchived = chat.archived;
    }
    const item: SidebarChat = { chat, mark: markOf(chat), working, asks };
    if (chat.archived) {
      group.archived.push(item);
    } else if (chat.pinned) {
      pinned.push(item);
    } else {
      group.chats.push(item);
    }
  }
  const list = [...groups.values()]
    .filter(g => q === '' || g.chats.length + g.archived.length > 0 || matchesParts(q, g.name))
    .filter(g => g.project !== null || g.chats.length + g.archived.length > 0)
    .sort((a, b) => (a.project === null ? -1 : b.project === null ? 1 : a.name.localeCompare(b.name)));
  for (const g of list) {
    g.chats.sort(byRecent);
    g.archived.sort(byRecent);
    const here = activeGroup !== undefined && g.project === activeGroup;
    g.open = q !== '' || here || isOpen(nodes, g.key);
    g.archiveOpen = q !== '' || (here && activeArchived) || isOpen(nodes, archiveNodeOf(g.project));
  }
  return { pinned: pinned.sort(byRecent), groups: list, empty: !any };
}

/** The chats of a project (null — without one) not in the archive, pinned ones too, the newest message first; the private chat with the agent is not one of them. */
export function chatsOfProject(agent: AgentState, project: number | null): ChatItem[] {
  const personal = agent.member === null ? null : personalChat(agent.member.id);
  return Object.values(agent.chats).filter(c => c.project === project && !c.archived && c.id !== personal)
    .sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? '') || a.title.localeCompare(b.title));
}

/** What goes on in a project, for the lists of projects: `news` — something ended there while nobody looked. */
export type Activity = { unread: number; working: boolean; asks: boolean; news: boolean };

/**
 * What goes on in each project (null — without one, the private chat with the agent too), counted once for a list.
 * spec: brief/client-app.md#отметки-проектов (main repository)
 */
export function activityOf(agent: AgentState): Map<number | null, Activity> {
  const out = new Map<number | null, Activity>();
  const at = (project: number | null): Activity => {
    const known = out.get(project);
    if (known !== undefined) {
      return known;
    }
    const made = { unread: 0, working: false, asks: false, news: hasNews(agent, project) };
    out.set(project, made);
    return made;
  };
  at(null);
  for (const p of Object.values(agent.projects)) {
    at(p.id);
  }
  const personal = agent.member === null ? null : personalChat(agent.member.id);
  const count = (id: string, project: number | null, unread: number): void => {
    const status = own(agent.conversations, id)?.status;
    const a = at(project);
    a.unread += unread;
    a.working ||= status === 'working';
    a.asks ||= status === 'waiting';
  };
  if (personal !== null && !Object.hasOwn(agent.chats, personal)) {
    count(personal, null, 0);
  }
  for (const c of Object.values(agent.chats)) {
    if (!c.archived) {
      count(c.id, c.project, c.unread);
    }
  }
  return out;
}

/** What goes on in the projects other than this one, for the closed menu of projects. */
export function elsewhere(activity: Map<number | null, Activity>, project: number | null): Omit<Activity, 'unread'> {
  const others = [...activity].filter(([p]) => p !== project).map(([, a]) => a);
  return { asks: others.some(a => a.asks), working: others.some(a => a.working), news: others.some(a => a.news || a.unread > 0) };
}

/** Whether the member deletes a project: its owner and the owners of the agent, where the server offers it. */
export const mayDeleteProject = (agent: AgentState, project: number): boolean =>
  agent.features.includes('projects.edit') && (own(agent.projects, String(project))?.access === 'own' || (agent.rights.agentOwner && own(agent.projects, String(project)) !== undefined));

/** Whether the member creates projects from the app: the owners of the agent; others ask the agent. */
export const mayCreateProject = (agent: AgentState): boolean => agent.features.includes('projects.edit') && agent.rights.agentOwner;

/** Unread messages of all chats but the one on screen, for the badge of a closed sidebar. */
export const unreadTotal = (agent: AgentState, active: string | null): number =>
  Math.min(99, Object.values(agent.chats).reduce((n, c) => n + (c.id === active ? 0 : c.unread), 0));
