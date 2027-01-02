// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { decodeChat, decodeChatEffort, decodeChatInfo, decodeChatMembers, decodeChatModel, decodeChatModels, decodeHello, decodeProjectFiles, decodeProjectInfo } from '../../src/protocol/api.js';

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
    expect(decodeHello(hello)?.runLinks).toEqual([]);
    expect(decodeHello({ ...hello, runLinks: ['https://a.example/?run='] })?.runLinks).toEqual(['https://a.example/?run=']);
    expect(decodeHello({ ...hello, runLinks: 'x' })?.runLinks, 'nothing the app cannot live without').toEqual([]);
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
    expect(decodeChatInfo({ project: 2, model: 'm', effort: 'high', usage: { day: 0.1234 } })).toEqual({ project: 2, model: 'm', effort: 'high', usage: '$0.12', context: null, choice: null });
    expect(decodeChatInfo({ project: 2, model: 'm', effort: 'high', usage: { day: -1 } })).toBeNull();
    // spec: brief/client-app.md#расход-беседы (main repository) — a wrong spend does not throw the header away
    const spend = (of: unknown) => decodeChatInfo({ project: 2, model: 'm', effort: null, usage: { day: 0.1234, more: 1 }, spend: of });
    expect(spend({ usd: 0.0385, unknown: 2 })).toMatchObject({ usage: '$0.12', spend: { usd: 0.0385, unknown: 2 } });
    for (const bad of [null, 'x', [], { usd: -1, unknown: 0 }, { usd: 1 }]) {
      expect(spend(bad)).toMatchObject({ model: 'm', usage: '$0.12', spend: null });
    }
    expect(decodeChatInfo({ project: null, model: null, effort: null, usage: null })).not.toHaveProperty('spend');
    expect(decodeChatInfo({ project: null, model: null, effort: null, usage: null })).toEqual({ project: null, model: null, effort: null, usage: null, context: null, choice: null });
    expect(decodeChatInfo({ project: null, model: 'm', effort: null, usage: null, context: { used: 120000, limit: 160000 } })?.context).toEqual({ used: 120000, limit: 160000 });
    expect(decodeChatInfo({ project: null, model: 'm', effort: null, usage: null, context: { used: -1, limit: 0 } })?.context).toBeNull();
    expect(decodeChatInfo({ project: 'x' })).toBeNull();
  });

  // spec: brief/models.md#модель-чата (main repository)
  it('reads the model chosen for a chat and what can be chosen', () => {
    const info = { project: null, model: 'a:m', effort: null, usage: null };
    expect(decodeChatInfo({ ...info, choice: { model: null } })?.choice, 'a server without the effort of a chat').toEqual({ model: null, effort: null });
    expect(decodeChatInfo({ ...info, choice: { model: 'a:m', effort: 'high' } })?.choice).toEqual({ model: 'a:m', effort: 'high' });
    expect(decodeChatInfo({ ...info, choice: null })?.choice).toBeNull();
    expect(decodeChatInfo(info)?.choice, 'an older server tells no choice').toBeNull();
    expect(decodeChatInfo({ ...info, choice: { model: 5 } })?.choice, 'a choice that is not a name is not shown').toBeNull();

    expect(decodeChatModels({ items: [{ model: 'a:m', roles: ['main', 'strong'] }, { model: 'b:n' }, { model: '' }, 5], choice: 'a:m' }))
      .toEqual({ items: [{ model: 'a:m', roles: ['main', 'strong'] }, { model: 'b:n', roles: [] }], choice: 'a:m', efforts: [], effort: null, categories: [] });
    expect(decodeChatModels({ items: [], choice: null, efforts: ['low', 7, 'high'], effort: 'high' })).toEqual({ items: [], choice: null, efforts: ['low', 'high'], effort: 'high', categories: [] });
    // spec: brief/models.md#модель-чата-по-категориям (main repository)
    expect(decodeChatModels({
      items: [], choice: null, categories: [
        { category: 'speech', items: ['parakeet:asr', 7, ''], choice: 'parakeet:asr' },
        { category: 'vision', items: ['a:eye'], choice: null },
        { category: 'text', items: ['a:m'], choice: null },
        { category: 'Bad!', items: ['a:m'], choice: null },
        { category: 'image', items: [], choice: null },
        { category: 'video', items: ['a:v'], choice: 5 },
      ],
    })?.categories).toEqual([
      { category: 'speech', items: ['parakeet:asr'], choice: 'parakeet:asr' },
      { category: 'vision', items: ['a:eye'], choice: null },
    ]);
    expect(decodeChatEffort({ effort: 'max' })).toEqual({ effort: 'max' });
    expect(decodeChatEffort({ effort: null })).toEqual({ effort: null });
    expect(decodeChatEffort({})).toBeNull();
    expect(decodeChatModels({ items: 'x' })).toBeNull();
    expect(decodeChatModels({ items: [], choice: 7 })).toBeNull();

    expect(decodeChatModel({ model: null })).toEqual({ model: null });
    expect(decodeChatModel({ model: 'a:m' })).toEqual({ model: 'a:m' });
    expect(decodeChatModel({})).toBeNull();
    expect(decodeChatModel({ model: 7 })).toBeNull();
  });
});
