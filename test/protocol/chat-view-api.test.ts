// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { decodeChat, decodeChatInfo, decodeChatMembers, decodeHello, decodeProjectFiles, decodeProjectInfo } from '../../src/protocol/api.js';

const chat = { id: 'ws:c1', kind: 'shared', project: 2, title: 'T', archived: false, lastMessageAt: null, canWrite: true, messenger: null };
const hello = { protocol: 1, epoch: 'e', member: { id: 3, name: 'Ann' }, messengers: [], limits: { text: 1, files: 1, page: 1, chats: 1 }, rights: { agentOwner: false } };

describe('the answers the chat view reads', () => {
  it('takes marks of a chat, and none from an older server', () => {
    expect(decodeChat(chat)).toMatchObject({ pinned: false, unread: 0 });
    expect(decodeChat({ ...chat, pinned: true, unread: 7 })).toMatchObject({ pinned: true, unread: 7 });
    expect(decodeChat({ ...chat, unread: 5000 })?.unread).toBe(99);
    expect(decodeChat({ ...chat, unread: -1 })).toBeNull();
    expect(decodeChat({ ...chat, pinned: 'yes' })).toBeNull();
  });

  it('takes the features of the server, none when it names none', () => {
    expect(decodeHello(hello)?.features).toEqual([]);
    expect(decodeHello({ ...hello, features: ['marks', 'info'] })?.features).toEqual(['marks', 'info']);
    expect(decodeHello({ ...hello, features: 'marks' })).toBeNull();
  });

  it('reads the members of a chat and of a project', () => {
    expect(decodeChatMembers({ items: [{ id: 1, name: 'Ann', creator: true }, { id: 0, name: 'x' }, { id: 2, name: 'Bob' }] }))
      .toEqual([{ id: 1, name: 'Ann', creator: true }, { id: 2, name: 'Bob', creator: false }]);
    const p = decodeProjectInfo({ id: 4, name: 'Site', goal: 'g', status: 'active', access: 'write', owner: { id: 1, name: 'Ann' }, members: [{ id: 2, name: 'Bob', level: 'read' }, { id: 'x' }] });
    expect(p).toMatchObject({ id: 4, owner: { id: 1, name: 'Ann' }, members: [{ id: 2, name: 'Bob', level: 'read' }] });
    expect(decodeProjectInfo({ id: 4 })).toBeNull();
  });

  it('keeps only names of one part in a folder listing', () => {
    const files = decodeProjectFiles({ path: 'docs', items: [
      { name: 'a.md', dir: false, size: 10, modified: '2026-12-11T00:00:00+00:00' },
      { name: 'src', dir: true, size: 0, modified: null },
      { name: '..', dir: true, size: 0, modified: null },
      { name: '../etc', dir: false, size: 1, modified: null },
      { name: 'a\\b', dir: false, size: 1, modified: null },
    ] });
    expect(files?.items.map(f => f.name)).toEqual(['a.md', 'src', 'a\\b']);
    expect(files?.path).toBe('docs');
  });

  it('reads the header of a chat, nothing hidden shown as null', () => {
    expect(decodeChatInfo({ project: 2, model: 'm', effort: 'high', usage: { day: 0.1234 } })).toEqual({ project: 2, model: 'm', effort: 'high', usage: '$0.12', context: null });
    expect(decodeChatInfo({ project: 2, model: 'm', effort: 'high', usage: { day: -1 } })).toBeNull();
    expect(decodeChatInfo({ project: null, model: null, effort: null, usage: null })).toEqual({ project: null, model: null, effort: null, usage: null, context: null });
    expect(decodeChatInfo({ project: null, model: 'm', effort: null, usage: null, context: { used: 120000, limit: 160000 } })?.context).toEqual({ used: 120000, limit: 160000 });
    expect(decodeChatInfo({ project: null, model: 'm', effort: null, usage: null, context: { used: -1, limit: 0 } })?.context).toBeNull();
    expect(decodeChatInfo({ project: 'x' })).toBeNull();
  });
});
