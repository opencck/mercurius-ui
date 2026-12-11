// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ChatItem } from '../../src/protocol/index.js';
import { markOf, sidebarOf, unreadTotal } from '../../src/app/sidebar.js';
import { agentAdded, chatsLoaded, emptyState, eventReceived, helloReceived, newAgent, projectsLoaded } from '../../src/state/index.js';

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

  it('leaves the personal chat out (it has its own place) and searches titles and projects', () => {
    expect(JSON.stringify(sidebarOf(agent))).not.toContain('ws:p5');
    expect(sidebarOf(agent, 'rel').groups.map(g => g.chats.map(c => c.chat.id))).toEqual([['ws:c4']]);
    expect(sidebarOf(agent, 'SITE').groups.flatMap(g => g.chats.map(c => c.chat.id))).toEqual(['ws:c4', 'telegram:-100']);
    expect(sidebarOf(agent, 'nothing').groups).toEqual([]);
  });

  it('marks places by messenger and counts unread of chats not on screen', () => {
    expect(markOf(chat('x', { kind: 'place', messenger: 'slack' }))).toBe('slack');
    expect(markOf(chat('x', { kind: 'place', messenger: 'matrix' }))).toBe('place');
    expect(unreadTotal(agent, null)).toBe(8);
    expect(unreadTotal(agent, 'ws:c4')).toBe(3);
  });
});
