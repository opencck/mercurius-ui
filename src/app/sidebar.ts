// What the sidebar of the chat view shows: the pinned chats first, then chats without a project, then each project
// with its chats (the member's own, shared, places of messengers); archived ones apart, at the end of their group.
// Search by the title of a chat or the name of its project. Pure: the component only draws it.
// spec: brief/client-app.md#вид-чат-и-вид-консоль (main repository) — слева проекты и их чаты
import type { ChatItem } from '../protocol/index.js';
import { own, personalChat, type AgentState } from '../state/index.js';

/** private — the member's own chat of the app, shared — a group chat of a project, telegram/slack — a place */
export type ChatMark = 'personal' | 'private' | 'shared' | 'telegram' | 'slack' | 'place';

export type SidebarChat = { chat: ChatItem; mark: ChatMark; working: boolean };
export type SidebarGroup = { project: number | null; name: string; chats: SidebarChat[]; archived: SidebarChat[] };
export type Sidebar = { pinned: SidebarChat[]; groups: SidebarGroup[]; empty: boolean };

export function markOf(c: ChatItem): ChatMark {
  if (c.kind === 'place') {
    return c.messenger === 'telegram' || c.messenger === 'slack' ? c.messenger : 'place';
  }
  return c.kind === 'shared' ? 'shared' : 'private';
}

const byRecent = (a: SidebarChat, b: SidebarChat): number =>
  (b.chat.lastMessageAt ?? '').localeCompare(a.chat.lastMessageAt ?? '') || a.chat.title.localeCompare(b.chat.title);

export function projectName(agent: AgentState, project: number): string {
  return own(agent.projects, String(project))?.name ?? '#' + String(project);
}

export function sidebarOf(agent: AgentState, query = ''): Sidebar {
  const q = query.trim().toLocaleLowerCase();
  const personal = agent.member === null ? null : personalChat(agent.member.id);
  const pinned: SidebarChat[] = [];
  const groups = new Map<number | null, SidebarGroup>();
  // projects the member sees, even without chats, so a new chat can start there
  for (const p of Object.values(agent.projects)) {
    groups.set(p.id, { project: p.id, name: p.name, chats: [], archived: [] });
  }
  let any = false;
  for (const chat of Object.values(agent.chats)) {
    if (chat.id === personal) {
      continue;
    }
    any = true;
    const group = groups.get(chat.project) ?? { project: chat.project, name: chat.project === null ? '' : projectName(agent, chat.project), chats: [], archived: [] };
    groups.set(chat.project, group);
    if (q !== '' && !chat.title.toLocaleLowerCase().includes(q) && !group.name.toLocaleLowerCase().includes(q)) {
      continue;
    }
    const item: SidebarChat = { chat, mark: markOf(chat), working: own(agent.conversations, chat.id)?.status === 'working' };
    if (chat.archived) {
      group.archived.push(item);
    } else if (chat.pinned) {
      pinned.push(item);
    } else {
      group.chats.push(item);
    }
  }
  const list = [...groups.values()]
    .filter(g => q === '' || g.chats.length + g.archived.length > 0 || g.name.toLocaleLowerCase().includes(q))
    .filter(g => g.project !== null || g.chats.length + g.archived.length > 0)
    .sort((a, b) => (a.project === null ? -1 : b.project === null ? 1 : a.name.localeCompare(b.name)));
  for (const g of list) {
    g.chats.sort(byRecent);
    g.archived.sort(byRecent);
  }
  return { pinned: pinned.sort(byRecent), groups: list, empty: !any };
}

/** Unread messages of all chats but the one on screen, for the badge of a closed sidebar. */
export const unreadTotal = (agent: AgentState, active: string | null): number =>
  Math.min(99, Object.values(agent.chats).reduce((n, c) => n + (c.id === active ? 0 : c.unread), 0));
