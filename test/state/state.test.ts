import { decodePage } from '../../src/protocol/api.js';
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ChatEvent, ChatMessage } from '../../src/protocol/events.js';
import {
  agentAdded, agentRemoved, chatsLoaded, chatsOf, connectionChanged, emptyConversation, emptyState, eventApplied, eventReceived,
  helloReceived, layoutLoaded, liveStream, MAX_MESSAGES, MAX_STREAM_TEXT, MemoryStorage, newAgent, noticeReceived, openStorage, pageLoaded,
  pageReceived, pendingOf, personalChat, readJson, sendAcknowledged, sendFailed, sendRetried, sendStarted, StorageTooNew, writeJson,
  type Conversation,
} from '../../src/state/index.js';

const msg = (id: string, text = id, at: string | null = '2026-12-10T10:00:00+00:00', author: 'bot' | 'person' = 'bot'): ChatMessage =>
  ({ id, author, member: null, name: author === 'bot' ? 'M' : 'Ann', text, replyTo: null, buttons: [], files: [], at, editedAt: null });
const e = (seq: number | null, rest: Record<string, unknown>): ChatEvent => ({ chat: 'ws:c1', seq, ...rest }) as ChatEvent;
const apply = (c: Conversation, ...events: ChatEvent[]) => events.reduce((x, ev) => eventApplied(x, ev, 'M'), c);

describe('a conversation', () => {
  it('merges a stream by its id: start, deltas, steps, and the end that becomes the message', () => {
    const c = apply(emptyConversation('ws:c1'),
      e(1, { type: 'status', status: 'working' }),
      e(2, { type: 'stream.start', stream: 's', text: '' }),
      e(3, { type: 'stream.delta', stream: 's', text: 'Hel' }),
      e(4, { type: 'stream.step', stream: 's', step: 't1', title: 'read_file(a)', state: 'running' }),
      e(5, { type: 'stream.delta', stream: 's', text: 'lo' }),
      e(6, { type: 'stream.step', stream: 's', step: 't1', title: 'read_file(a)', state: 'done' }),
    );
    expect(liveStream(c)).toEqual({ id: 's', text: 'Hello', steps: [{ id: 't1', title: 'read_file(a)', state: 'done' }], done: false, message: null });
    expect(c.status).toBe('working');
    const done = apply(c, e(7, { type: 'stream.stop', stream: 's', text: 'Hello!', message: 'm9' }), e(8, { type: 'status', status: 'idle' }));
    expect(liveStream(done)).toBeNull();
    expect(done.messages).toEqual([{ ...msg('m9', 'Hello!', null), name: 'M' }]);
    expect(done.streams[0]).toMatchObject({ done: true, message: 'm9', steps: [{ state: 'done' }] });
  });

  it('drops the draft of a stream whose answer follows as messages, and bounds a stream', () => {
    const c = apply(emptyConversation('ws:c1'), e(1, { type: 'stream.start', stream: 's', text: 'x' }), e(2, { type: 'stream.stop', stream: 's', text: '', message: null }));
    expect(c.messages).toEqual([]);
    expect(c.streams[0]).toMatchObject({ text: '', done: true });
    const long = apply(emptyConversation('ws:c1'), e(1, { type: 'stream.start', stream: 's', text: '' }), e(2, { type: 'stream.delta', stream: 's', text: 'a'.repeat(MAX_STREAM_TEXT) }), e(3, { type: 'stream.delta', stream: 's', text: 'b' }));
    expect(liveStream(long)!.text.length).toBe(MAX_STREAM_TEXT);
  });

  it('learns with the newest page whether the agent works; a page that does not say changes nothing', () => {
    const at = '2026-12-16T10:00:00+00:00';
    const work = { ...emptyConversation('c'), status: 'working' as const, since: 5 };
    expect(pageLoaded(work, { items: [], next: null, working: null }, false)).toMatchObject({ status: 'idle', since: null });
    expect(pageLoaded(emptyConversation('c'), { items: [], next: null, working: at }, false)).toMatchObject({ status: 'working', since: Date.parse(at) });
    expect(pageLoaded(work, { items: [], next: null }, false)).toMatchObject({ status: 'working', since: 5 });
    expect(decodePage({ items: [], next: null })).not.toHaveProperty('working');
    expect(decodePage({ items: [], next: null, working: at })).toMatchObject({ working: at });
  });

  it('keeps one message per id across the history, a replay and live events; edits and deletes', () => {
    let c = pageLoaded(emptyConversation('ws:c1'), { items: [msg('m1'), msg('m2')], next: 7 }, false);
    c = apply(c, e(3, { type: 'message', message: msg('m2', 'm2', null) }), e(4, { type: 'message', message: msg('m3', 'q', null, 'person') }));
    expect(c.messages.map(m => m.id)).toEqual(['m1', 'm2', 'm3']);
    expect(c.messages[1]!.at).toBe('2026-12-10T10:00:00+00:00');
    c = apply(c, e(5, { type: 'edit', id: 'm1', text: 'changed', buttons: null }), e(6, { type: 'delete', id: 'm2' }), e(7, { type: 'edit', id: 'zz', text: 'x', buttons: null }));
    expect(c.messages.map(m => [m.id, m.text, m.editedAt])).toEqual([['m1', 'changed', ''], ['m3', 'q', null]]);
    c = pageLoaded(c, { items: [msg('m0'), msg('m1')], next: null }, true);
    expect(c.messages.map(m => m.id)).toEqual(['m0', 'm1', 'm3']);
    expect(c.older).toBeNull();
  });

  it('a snapshot replaces the history, keeps what came live and ends unfinished streams', () => {
    let c = apply(emptyConversation('ws:c1'), e(1, { type: 'message', message: msg('old', 'gone') }), e(2, { type: 'stream.delta', stream: 's', text: 'half' }), e(3, { type: 'message', message: msg('live', 'l', null) }));
    c = pageLoaded(c, { items: [msg('p1')], next: 3 }, true);
    c = pageLoaded(c, { items: [msg('a'), msg('b')], next: 1 }, false);
    expect(c.messages.map(m => m.id)).toEqual(['a', 'b', 'live']);
    expect(c.streams).toEqual([]);
    expect(c.older).toBe(1);
  });

  it('shows a file of the bot as a message whose file is fetched by its id, without keeping its content', () => {
    const c = apply(emptyConversation('ws:c1'), e(1, { type: 'file', id: 'm4', kind: 'photo', name: 'p.png', caption: 'look', contentBase64: 'AAAA', file: null, size: 3 }));
    expect(c.messages[0]).toMatchObject({ id: 'm4', text: 'look', files: [{ name: 'p.png', size: 3, file: 'm4' }] });
    expect(JSON.stringify(c)).not.toContain('AAAA');
  });
});

describe('a conversation at its bounds', () => {
  it('shows no draft for a stream whose start it did not see (after a snapshot); its end still brings the message', () => {
    let c = pageLoaded(emptyConversation('ws:c1'), { items: [msg('m1')], next: null }, false);
    c = apply(c, e(5, { type: 'stream.delta', stream: 's', text: 'tail' }));
    expect(c.streams).toEqual([]);
    expect(liveStream(c)).toBeNull();
    c = apply(c, e(6, { type: 'stream.stop', stream: 's', text: 'whole', message: 'm2' }));
    expect(c.messages.map(m => m.text)).toEqual(['m1', 'whole']);
  });

  it('keeps no gap at the cap: older pages stop, and trimmed live messages end the history', () => {
    const many = (from: number, n: number) => Array.from({ length: n }, (_, i) => msg(`m${from + i}`));
    let c = pageLoaded(emptyConversation('ws:c1'), { items: many(MAX_MESSAGES - 10, 10), next: 50 }, false);
    c = pageLoaded(c, { items: many(0, MAX_MESSAGES - 10), next: 40 }, true);
    expect(c.messages.length).toBe(MAX_MESSAGES);
    expect(c.older).toBe(40);
    // one more older page would not fit: only what fits next to the newest is kept, and there is no older page
    c = pageLoaded(c, { items: [msg('x1'), msg('x2')], next: 30 }, true);
    expect(c.messages.length).toBe(MAX_MESSAGES);
    expect(c.messages[0]!.id).toBe('m0');
    expect(c.older).toBeNull();
    let d = pageLoaded(emptyConversation('ws:c1'), { items: many(0, MAX_MESSAGES), next: 7 }, false);
    d = apply(d, e(1, { type: 'message', message: msg('new', 'n', null) }));
    expect(d.messages.length).toBe(MAX_MESSAGES);
    expect(d.messages[0]!.id).toBe('m1');
    expect(d.older).toBeNull();
  });
});

describe('records keyed by ids from the server', () => {
  it('takes chat ids such as __proto__ and constructor as plain keys', () => {
    let s = agentAdded(emptyState(), newAgent('a1', 'https://agent.example'));
    expect(eventReceived(s, 'a1', { chat: 'constructor', seq: 1, type: 'status', status: 'working' }).agents.a1!.conversations.constructor).toMatchObject({ status: 'working' });
    const chat = (id: string) => ({ id, kind: 'private' as const, project: null, title: id, mentionOnly: false, archived: false, lastMessageAt: null, canWrite: true, messenger: null, pinned: false, unread: 0 });
    s = chatsLoaded(s, 'a1', [chat('__proto__'), chat('toString')]);
    expect(Object.keys(s.agents.a1!.chats).sort()).toEqual(['__proto__', 'toString']);
    expect(chatsOf(s.agents.a1!, null).map(c => c.id).sort()).toEqual(['__proto__', 'toString']);
    s = eventReceived(s, 'a1', { chat: '__proto__', seq: 1, type: 'status', status: 'working' });
    expect(Object.hasOwn(s.agents.a1!.conversations, '__proto__')).toBe(true);
    expect(({} as Record<string, unknown>).status).toBeUndefined();
    expect(sendAcknowledged(s, 'a1', 'hasOwnProperty', { ack: 'x', duplicate: false })).toBe(s);
  });
});

describe('the state of the client app', () => {
  const start = () => {
    let s = agentAdded(emptyState(), newAgent('a1', 'https://agent.example'));
    s = helloReceived(s, 'a1', { protocol: 1, epoch: 'e', member: { id: 3, name: 'Ann' }, messengers: ['ws'], limits: { text: 65536, files: 10, page: 100, chats: 500 }, rights: { agentOwner: true }, features: [], manage: [] });
    return s;
  };

  it('holds several agents and picks the current one', () => {
    let s = start();
    s = agentAdded(s, newAgent('a2', 'https://other.example'));
    expect(s.current).toBe('a1');
    s = connectionChanged(s, 'a2', 'refused', '401');
    expect(s.agents.a2).toMatchObject({ connection: 'refused', detail: '401' });
    s = agentRemoved(s, 'a1');
    expect(s.current).toBe('a2');
    expect(s.agents.a1).toBeUndefined();
  });

  it('keeps a send until its message shows, and keeps the clientId through a failure and a retry', () => {
    let s = start();
    s = sendStarted(s, 'a1', { chat: 'ws:c1', text: 'hi', clientId: 'k1' });
    expect(pendingOf(s.agents.a1!, 'ws:c1').map(p => [p.clientId, p.status])).toEqual([['k1', 'sending']]);
    s = sendFailed(s, 'a1', 'k1', 'too often');
    s = sendRetried(s, 'a1', 'k1');
    expect(s.agents.a1!.pending.k1).toMatchObject({ clientId: 'k1', status: 'sending', error: null });
    s = sendAcknowledged(s, 'a1', 'k1', { ack: 'c5', duplicate: true });
    expect(s.agents.a1!.pending.k1).toMatchObject({ status: 'sent', ack: 'c5' });
    s = eventReceived(s, 'a1', e(9, { type: 'message', message: msg('c5', 'hi', null, 'person') }));
    expect(s.agents.a1!.pending).toEqual({});
  });

  it('a receipt that comes after its message settles the send at once', () => {
    let s = start();
    s = sendStarted(s, 'a1', { chat: 'ws:c1', text: 'hi', clientId: 'k1' });
    s = pageReceived(s, 'a1', 'ws:c1', { items: [msg('c5', 'hi', null, 'person')], next: null }, false);
    s = sendAcknowledged(s, 'a1', 'k1', { ack: 'c5', duplicate: false });
    expect(s.agents.a1!.pending).toEqual({});
  });

  it('a chat that leaves the list takes its conversation and its sends along; the personal chat stays', () => {
    let s = start();
    const chat = { id: 'ws:c1', kind: 'shared' as const, project: 2, title: 'T', mentionOnly: false, archived: false, lastMessageAt: null, canWrite: true, messenger: null, pinned: false, unread: 0 };
    s = chatsLoaded(s, 'a1', [chat]);
    s = eventReceived(s, 'a1', e(1, { type: 'status', status: 'working' }));
    s = eventReceived(s, 'a1', { chat: personalChat(3), seq: 1, type: 'status', status: 'working' });
    s = sendStarted(s, 'a1', { chat: 'ws:c1', text: 'x', clientId: 'k' });
    s = noticeReceived(s, 'a1', { type: 'chats.changed' });
    expect(s.agents.a1!.chatsStale).toBe(true);
    s = chatsLoaded(s, 'a1', []);
    expect(Object.keys(s.agents.a1!.conversations)).toEqual(['ws:p3']);
    expect(s.agents.a1!.pending).toEqual({});
    expect(s.agents.a1!.chatsStale).toBe(false);
  });

  // spec: brief/client-app.md#сведения-для-шапки-чата (main repository) — a choice changed anywhere
  it('counts the changes of the choice of each chat', () => {
    let s = start();
    s = noticeReceived(s, 'a1', { type: 'chat.choice', chat: 'ws:c1' });
    s = noticeReceived(s, 'a1', { type: 'chat.choice', chat: 'ws:c1' });
    s = noticeReceived(s, 'a1', { type: 'chat.choice', chat: 'telegram:-100#7' });
    expect({ ...s.agents.a1!.choices }).toEqual({ 'ws:c1': 2, 'telegram:-100#7': 1 });
  });

  it('orders the chats of a project and marks a layout changed elsewhere', () => {
    let s = start();
    const c = (id: string, lastMessageAt: string | null, archived = false) => ({ id, kind: 'private' as const, project: null, title: id, mentionOnly: false, archived, lastMessageAt, canWrite: true, messenger: null, pinned: false, unread: 0 });
    s = chatsLoaded(s, 'a1', [c('ws:c1', '2026-12-01'), c('ws:c2', '2026-12-09'), c('ws:c3', '2026-12-10', true)]);
    expect(chatsOf(s.agents.a1!, null).map(x => x.id)).toEqual(['ws:c2', 'ws:c1', 'ws:c3']);
    s = layoutLoaded(s, 'a1', 2, { schema: 1, panes: [], tree: {} }, 4);
    expect(noticeReceived(s, 'a1', { type: 'layout.changed', project: 2, version: 4, window: 'main' })).toBe(s);
    s = noticeReceived(s, 'a1', { type: 'layout.changed', project: 2, version: 5, window: 'main' });
    expect(s.agents.a1!.layouts['2']).toMatchObject({ version: 5, stale: true });
  });

  it('never changes the state it was given', () => {
    const s = start();
    const frozen = JSON.stringify(s);
    eventReceived(s, 'a1', e(1, { type: 'message', message: msg('m') }));
    sendStarted(s, 'a1', { chat: 'ws:c1', text: 'x', clientId: 'k' });
    expect(JSON.stringify(s)).toBe(frozen);
  });
});

describe('the storage of the device', () => {
  it('writes the schema on a new device, migrates an older one step by step and refuses a newer one', async () => {
    const fresh = new MemoryStorage();
    await openStorage(fresh, 2, () => Promise.reject(new Error('not on a new device')));
    expect(fresh.data.get('schema')).toBe('2');

    const old = new MemoryStorage();
    await old.set('schema', '0');
    await old.set('lang', 'ru');
    const steps: number[] = [];
    await openStorage(old, 2, async (from, st) => {
      steps.push(from);
      if (from === 0) {
        await st.set('settings', JSON.stringify({ lang: await st.get('lang') }));
        await st.delete('lang');
      }
    });
    expect(steps).toEqual([0, 1]);
    expect(old.data.get('schema')).toBe('2');
    expect(await readJson(old, 'settings', v => v as { lang: string })).toEqual({ lang: 'ru' });

    const newer = new MemoryStorage();
    await newer.set('schema', '5');
    await expect(openStorage(newer, 2, () => Promise.resolve())).rejects.toBeInstanceOf(StorageTooNew);
  });

  it('reads JSON through a check and treats broken data as absent', async () => {
    const st = new MemoryStorage();
    await writeJson(st, 'agents', [{ id: 'a1' }]);
    expect(await readJson(st, 'agents', v => (Array.isArray(v) ? v : null))).toEqual([{ id: 'a1' }]);
    await st.set('agents', '{broken');
    expect(await readJson(st, 'agents', v => v)).toBeNull();
    expect(await readJson(st, 'missing', v => v)).toBeNull();
  });
});
