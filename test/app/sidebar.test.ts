// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ChatItem } from '../../src/protocol/index.js';
import { activityOf, elsewhere, isOpen, markOf, mayCreateProject, mayDeleteProject, sidebarOf, unreadTotal } from '../../src/app/sidebar.js';
import { agentAdded, chatsLoaded, emptyConversation, emptyState, eventReceived, helloReceived, newAgent, projectNews, projectSeen, projectsLoaded, type ClientState } from '../../src/state/index.js';

const chat = (id: string, over: Partial<ChatItem> = {}): ChatItem => ({
  id, kind: 'private', project: null, title: id, mentionOnly: false, archived: false, lastMessageAt: null, canWrite: true, messenger: null,
  pinned: false, unread: 0, ...over,
});

function agentWith(chats: ChatItem[]) {
  let s = agentAdded(emptyState(), newAgent('a', 'https://a.example'));
  s = helloReceived(s, 'a', { protocol: 1, epoch: 'e', member: { id: 5, name: 'Ann' }, messengers: [], limits: { text: 1, files: 1, page: 1, chats: 1 }, rights: { agentOwner: false }, features: [], manage: [] });
  s = projectsLoaded(s, 'a', [{ id: 2, name: 'Site', goal: '', status: 'active', access: 'write' }, { id: 3, name: 'Archive', goal: '', status: 'active', access: 'read' }]);
  s = chatsLoaded(s, 'a', chats);
  s = eventReceived(s, 'a', { chat: 'ws:c4', seq: 1, type: 'status', status: 'working' });
  return s.agents.a!;
}

describe('the sidebar of the chat view', () => {
  const agent = agentWith([
    chat('ws:p5', { title: 'me' }),
    chat('ws:c1', { title: 'Notes', lastMessageAt: '2026-12-01' }),
    chat('ws:c2', { title: 'Ideas', lastMessageAt: '2026-12-09', pinned: true, unread: 3 }),
    chat('ws:c3', { title: 'Old', archived: true }),
    chat('ws:c4', { title: 'Release', kind: 'shared', project: 2, unread: 5 }),
    chat('telegram:-100', { title: 'Team', kind: 'place', messenger: 'telegram', project: 2 }),
  ]);

  it('puts pinned chats first, then chats without a project, then projects by name', () => {
    const view = sidebarOf(agent);
    expect(view.pinned.map(c => c.chat.id)).toEqual(['ws:c2']);
    expect(view.groups.map(g => g.name)).toEqual(['', 'Archive', 'Site']);
    expect(view.groups[0]!.chats.map(c => c.chat.id)).toEqual(['ws:c1']);
    expect(view.groups[0]!.archived.map(c => c.chat.id)).toEqual(['ws:c3']);
    expect(view.groups[2]!.chats.map(c => [c.chat.id, c.mark, c.working])).toEqual([['ws:c4', 'shared', true], ['telegram:-100', 'telegram', false]]);
    expect(view.empty).toBe(false);
  });

  it('tells a chat whose turn waits for a decision from one that works', () => {
    const asked = { ...agent, conversations: { 'ws:c4': { ...emptyConversation('ws:c4'), status: 'waiting' } } };
    const site = sidebarOf(asked).groups.find(g => g.name === 'Site')!;
    expect(site.chats.map(c => [c.chat.id, c.working, c.asks])).toEqual([['ws:c4', false, true], ['telegram:-100', false, false]]);
    expect(site.summary).toMatchObject({ working: false, asks: true });
  });

  it('leaves the personal chat out (it has its own place) and searches titles and projects', () => {
    expect(JSON.stringify(sidebarOf(agent))).not.toContain('ws:p5');
    expect(sidebarOf(agent, 'rel').groups.map(g => g.chats.map(c => c.chat.id))).toEqual([['ws:c4']]);
    expect(sidebarOf(agent, 'SITE').groups.flatMap(g => g.chats.map(c => c.chat.id))).toEqual(['ws:c4', 'telegram:-100']);
    expect(sidebarOf(agent, 'nothing').groups).toEqual([]);
    expect(sidebarOf(agent, 'si rel').groups.map(g => g.chats.map(c => c.chat.id)), 'parts over the chat and its project').toEqual([['ws:c4']]);
  });

  it('folds projects and their archives by default, and keeps chats without a project open', () => {
    const view = sidebarOf(agent);
    expect(view.groups.map(g => [g.name, g.open, g.archiveOpen])).toEqual([['', true, false], ['Archive', false, false], ['Site', false, false]]);
    expect(isOpen({}, 'none')).toBe(true);
    expect(isOpen({}, 'project:2')).toBe(false);
    expect(isOpen({ none: false, 'project:2': true }, 'none')).toBe(false);
  });

  it('opens what the member chose, the archive of a project apart from the project', () => {
    const view = sidebarOf(agent, '', { 'project:2': true, 'archive:none': true, none: false });
    expect(view.groups.map(g => [g.key, g.open, g.archiveOpen])).toEqual([['none', false, true], ['project:3', false, false], ['project:2', true, false]]);
  });

  it('shows the project of the chat on screen and everything found, without changing the choice', () => {
    const nodes = { 'project:2': false };
    expect(sidebarOf(agent, '', nodes, 'ws:c4').groups.find(g => g.project === 2)?.open).toBe(true);
    expect(sidebarOf(agent, 'rel', nodes).groups.map(g => g.open)).toEqual([true]);
    expect(sidebarOf(agent, 'old', nodes).groups.map(g => g.archiveOpen)).toEqual([true]);
    expect(nodes).toEqual({ 'project:2': false });
  });

  it('sums up a folded project: its chats, unread and a running turn', () => {
    const site = sidebarOf(agent).groups.find(g => g.project === 2)!;
    expect(site.summary).toEqual({ chats: 2, unread: 5, working: true, asks: false });
  });

  // spec: brief/client-app.md#отметки-проектов (main repository)
  it('tells of each project what goes on in it, and of the others together', () => {
    let s: ClientState = { agents: { a: agentWith([
      chat('ws:c4', { project: 2 }), chat('ws:c5', { project: 3, unread: 2 }), chat('ws:c6', { project: 3, unread: 7, archived: true }),
    ]) }, current: 'a' };
    s = eventReceived(s, 'a', { chat: 'ws:p5', seq: 1, type: 'status', status: 'waiting' });
    s = projectNews(s, 'a', 2);
    const a = activityOf(s.agents.a!);
    expect(a.get(2)).toEqual({ unread: 0, working: true, asks: false, news: true });
    expect(a.get(3)).toEqual({ unread: 2, working: false, asks: false, news: false });
    expect(a.get(null), 'the private chat with the agent').toEqual({ unread: 0, working: false, asks: true, news: false });
    expect(elsewhere(a, 2)).toEqual({ asks: true, working: false, news: true });
    expect(elsewhere(a, null)).toEqual({ asks: false, working: true, news: true });
    expect(activityOf(projectSeen(s, 'a', 2).agents.a!).get(2)?.news).toBe(false);
  });

  it('offers deleting to the owner of a project and to the owners of the agent, creating — to the latter', () => {
    const a = agentWith([]);
    expect([mayDeleteProject(a, 2), mayCreateProject(a)]).toEqual([false, false]);
    const served = { ...a, features: ['projects.edit'], projects: { ...a.projects, 4: { id: 4, name: 'Own', goal: '', status: 'active', access: 'own' } } };
    expect([mayDeleteProject(served, 2), mayDeleteProject(served, 4), mayCreateProject(served)]).toEqual([false, true, false]);
    const owner = { ...served, rights: { agentOwner: true } };
    expect([mayDeleteProject(owner, 2), mayDeleteProject(owner, 99), mayCreateProject(owner)]).toEqual([true, false, true]);
  });

  it('marks places by messenger and counts unread of chats not on screen', () => {
    expect(markOf(chat('x', { kind: 'place', messenger: 'slack' }))).toBe('slack');
    expect(markOf(chat('x', { kind: 'place', messenger: 'matrix' }))).toBe('place');
    expect(unreadTotal(agent, null)).toBe(8);
    expect(unreadTotal(agent, 'ws:c4')).toBe(3);
  });
});
