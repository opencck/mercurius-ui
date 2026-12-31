// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { decodeChats, decodeHello, decodePage, decodeSince, decodeTicket, decodeUpload } from '../../src/protocol/api.js';
import { decodeEvent, decodeNotice } from '../../src/protocol/events.js';

const ev = (type: string, payload: unknown, seq: number | null = 1, chat = 'ws:c1') => ({ chat, ...(seq === null ? {} : { seq }), type, payload });

describe('decodeEvent', () => {
  it('reads every event the server sends', () => {
    expect(decodeEvent(ev('message', { id: 'm1', text: 'hi', parse_mode: 'markdown', buttons: [[{ text: 'Yes', data: 'y' }]], reply_to: null })))
      .toEqual({ chat: 'ws:c1', seq: 1, type: 'message', message: { id: 'm1', author: 'bot', member: null, name: '', text: 'hi', replyTo: null, buttons: [[{ text: 'Yes', data: 'y' }]], files: [], at: null, editedAt: null } });
    expect(decodeEvent(ev('message', { id: 'c2', from: 'p3', member: 3, name: 'Ann', text: 'q', reply_to: null, files: [{ name: 'a.png', mime: 'image/png', size: 5, file: 'ws:u1' }] })))
      .toMatchObject({ message: { author: 'person', member: 3, name: 'Ann', files: [{ name: 'a.png', mime: 'image/png', size: 5, file: 'ws:u1' }] } });
    expect(decodeEvent(ev('message', { id: '5', entry: 9, author: 'person', member: null, name: 'Bob', text: 't', replyTo: null, buttons: [], files: [], at: '2026-12-10T10:00:00+00:00', editedAt: null }, 4, 'telegram:-100#7')))
      .toMatchObject({ chat: 'telegram:-100#7', message: { author: 'person', at: '2026-12-10T10:00:00+00:00' } });
    expect(decodeEvent(ev('edit', { id: 'm1', text: 'x', buttons: [] }))).toMatchObject({ type: 'edit', id: 'm1', text: 'x', buttons: [] });
    expect(decodeEvent(ev('delete', { id: 'm1' }))).toMatchObject({ type: 'delete', id: 'm1' });
    expect(decodeEvent(ev('file', { id: 'm2', kind: 'photo', name: 'p.png', caption: null, content_base64: 'AAEC' }))).toMatchObject({ type: 'file', contentBase64: 'AAEC', file: null, caption: '' });
    expect(decodeEvent(ev('file', { id: 'm3', kind: 'document', name: 'big.zip', caption: 'c', too_big: true, file: 'm3', size: 23_009_968 }))).toMatchObject({ contentBase64: null, file: 'm3', size: 23_009_968 });
    expect(decodeEvent(ev('stream.start', { stream: 'st1', text: '' }))).toMatchObject({ type: 'stream.start', stream: 'st1' });
    expect(decodeEvent(ev('stream.delta', { stream: 'st1', text: 'ab' }))).toMatchObject({ type: 'stream.delta', text: 'ab', from: 1 });
    expect(decodeEvent(ev('stream.delta', { stream: 'st1', text: 'abc', from: 3 }, 5))).toMatchObject({ seq: 5, from: 3 });
    // the server joins deltas up to 256 KiB: such a delta is not dropped
    expect(decodeEvent(ev('stream.delta', { stream: 'st1', text: 'x'.repeat(262_144), from: 3 }, 5))).not.toBeNull();
    expect(decodeEvent(ev('stream.step', { stream: 'st1', step: 's1', title: 'read_file(a)', state: 'running' }))).toMatchObject({ state: 'running' });
    expect(decodeEvent(ev('stream.stop', { stream: 'st1', text: 'done', message: 'm9' }))).toMatchObject({ message: 'm9' });
    expect(decodeEvent(ev('stream.stop', { stream: 'st1', text: '', message: null }))).toMatchObject({ message: null });
    expect(decodeEvent(ev('status', { status: 'working' }))).toMatchObject({ status: 'working' });
    expect(decodeEvent(ev('usage', { input: 10, output: 3, model: 'm' }))).toMatchObject({ usage: { input: 10, output: 3, model: 'm' } });
    expect(decodeEvent(ev('ack', { id: 'c2', clientId: 'abc' }, null))).toEqual({ chat: 'ws:c1', seq: null, type: 'ack', id: 'c2', clientId: 'abc' });
    expect(decodeEvent(ev('answer', { callback_id: 'ws:cb1', text: 'ok', alert: false }, null))).toMatchObject({ callbackId: 'ws:cb1' });
    expect(decodeEvent(ev('note', { message: 'm7', state: 'waiting' }, 4))).toEqual({ chat: 'ws:c1', seq: 4, type: 'note', message: 'm7', state: 'waiting' });
    expect(decodeEvent(ev('note', { message: 'm7', state: 'lost' }, 4)), 'a state it does not know').toBeNull();
    // spec: brief/client-app.md#порядок-ленты
    expect(['taken', 'taken'].map((state, i) => decodeEvent(ev('note', { message: 'm7', state, ...(i === 1 ? { moved: true } : {}) }, 4)))).toMatchObject([{ moved: false }, { moved: true }]);
  });

  // spec: brief/client-app.md#ход-субагента
  it('the parts of a delegation come with its step and by themselves, field by field', () => {
    const step = { stream: 's', step: 'k1', title: 'delegate_task', state: 'running', tool: 'delegate_task', kind: 'delegate' };
    expect(decodeEvent(ev('stream.step', { ...step, parts: [{ run: 8, goal: 'Read', state: 'running' }, 7, { run: 'x', goal: 5 }] }, 4))).toMatchObject({ info: { parts: [{ run: 8, goal: 'Read', state: 'running' }, { run: null, goal: '', state: '' }] } });
    expect(decodeEvent(ev('step.parts', { step: 'k1', parts: [{ run: null, goal: '', state: 'waiting' }] }, 4))).toMatchObject({ type: 'step.parts', step: 'k1', parts: [{ run: null, state: 'waiting' }] });
    expect(decodeEvent(ev('step.parts', { step: 'k1' }, 4))).toBeNull();
    // the words of a thought and of a report, of no other step
    expect(['thought', 'report', 'read'].map(kind => decodeEvent(ev('stream.step', { ...step, kind, text: 'words' }, 4))).map(e => (e as { info: { text?: string } }).info.text)).toEqual(['words', 'words', undefined]);
    expect(decodeEvent(ev('typing', {}, null))).toEqual({ chat: 'ws:c1', seq: null, type: 'typing' });
  });

  it('drops wrong types, missing fields, oversize values and unknown events', () => {
    const bad = [
      null, 'x', [], { chat: 'ws:c1', seq: 1, type: 'message' },
      ev('message', { id: 5, text: 'x' }),
      ev('message', { id: 'm', text: 'x'.repeat(200_000) }),
      ev('message', { id: 'm', text: 'x', buttons: [[{ text: 1, data: 'y' }]] }),
      ev('message', { id: 'm', text: 'x', buttons: Array.from({ length: 21 }, () => []) }),
      ev('message', { id: 'm', text: 'x', author: 'admin' }),
      ev('message', { id: 'm', text: 'x', files: Array.from({ length: 11 }, () => ({ name: 'a' })) }),
      ev('message', { id: 'm', text: 'x', member: -1 }),
      ev('edit', { id: 'm', text: 3 }),
      ev('file', { id: 'm', name: 'a', content_base64: '<script>' }),
      ev('file', { id: 'm', name: 'a', content_base64: 'A'.repeat(400_000) }),
      ev('stream.step', { stream: 's', step: 'x', title: 't', state: 'exploded' }),
      ev('stream.delta', { stream: 's', text: 'a', from: 6 }, 5),
      ev('stream.delta', { stream: 's', text: 'a', from: '3' }, 5),
      ev('status', { status: 'Working!' }),
      ev('usage', { cost: { nested: 1 } }),
      ev('location', { id: 'm', latitude: 1, longitude: 2 }),
      ev('message', { id: 'm', text: 'x' }, 0),
      ev('message', { id: 'm', text: 'x' }, null),
      ev('typing', {}, 3),
      ev('message', { id: 'm', text: 'x' }, 1, ''),
      { chat: 'ws:c1', seq: 1.5, type: 'delete', payload: { id: 'm' } },
    ];
    for (const b of bad) {
      expect(decodeEvent(b), JSON.stringify(b).slice(0, 120)).toBeNull();
    }
  });

  it('reads the notices', () => {
    expect(decodeNotice('chats.changed', {})).toEqual({ type: 'chats.changed' });
    expect(decodeNotice('chat.choice', { chat: 'ws:c5' })).toEqual({ type: 'chat.choice', chat: 'ws:c5' });
    expect(decodeNotice('chat.choice', { chat: '' })).toBeNull();
    expect(decodeNotice('chat.choice', {})).toBeNull();
    expect(decodeNotice('layout.changed', { project: null, version: 3 })).toEqual({ type: 'layout.changed', project: null, version: 3, window: 'main' });
    // spec: brief/client-app.md#окна-приложения (main repository) — a layout of another window, the windows changed
    expect(decodeNotice('layout.changed', { project: 2, version: 3, window: 'w2' })).toEqual({ type: 'layout.changed', project: 2, version: 3, window: 'w2' });
    expect(decodeNotice('layout.changed', { project: 2, version: 3, window: 'W 2' })).toBeNull();
    expect(decodeNotice('windows.changed', {})).toEqual({ type: 'windows.changed' });
    expect(decodeNotice('layout.changed', { project: 'x', version: 3 })).toBeNull();
    expect(decodeNotice('approval', {})).toBeNull();
  });
});

describe('the answers of the methods', () => {
  it('reads the hello and refuses a broken one', () => {
    const hello = { protocol: 1, epoch: 'e1', member: { id: 3, name: 'Ann' }, messengers: ['ws', 'telegram'], limits: { text: 65536, files: 10, page: 100, chats: 500 }, rights: { agentOwner: true } };
    expect(decodeHello(hello)).toEqual({ ...hello, features: [], runLinks: [], tabLinks: [], manage: [] });
    expect(decodeHello({ ...hello, rights: { agentOwner: 'yes' } })).toBeNull();
    expect(decodeHello({ ...hello, member: { id: 0 } })).toBeNull();
  });

  it('keeps the chats that pass and drops the rest', () => {
    const good = { id: 'ws:c1', kind: 'shared', project: 2, title: 'T', mentionOnly: true, archived: false, lastMessageAt: null, canWrite: true };
    const place = { id: 'telegram:-100', kind: 'place', messenger: 'telegram', project: 2, title: 'G', archived: false, canWrite: false };
    expect(decodeChats({ items: [good, place, { ...good, kind: 'secret' }, 'x'] })).toEqual([
      { ...good, messenger: null, pinned: false, unread: 0 },
      { ...place, mentionOnly: false, lastMessageAt: null, pinned: false, unread: 0 },
    ]);
    expect(decodeChats({ items: 'x' })).toBeNull();
  });

  it('reads a page of the history', () => {
    const item = { id: 'm1', author: 'bot', member: null, name: 'Mercurius', text: 'hi', replyTo: null, buttons: [], files: [], at: '2026-12-10T10:00:00+00:00', editedAt: null };
    expect(decodePage({ items: [item], next: 41 })).toEqual({ items: [item], next: 41 });
    expect(decodePage({ items: [item], next: 'x' })).toBeNull();
  });

  it('turns a replay with a hole into a snapshot, and skips events this client does not show', () => {
    const delta = ev('stream.delta', { stream: 's', text: 'a' }, 5);
    expect(decodeSince({ events: [delta] }, 'ws:c1')).toEqual({ snapshot: false, events: [decodeEvent(delta)] });
    expect(decodeSince({ snapshot: true }, 'ws:c1')).toEqual({ snapshot: true });
    expect(decodeSince({ events: [ev('stream.delta', { stream: 's', text: 1 }, 5)] }, 'ws:c1')).toEqual({ snapshot: true });
    expect(decodeSince({ events: [ev('stream.delta', { stream: 's', text: 'a' }, 5, 'ws:c2')] }, 'ws:c1')).toEqual({ snapshot: true });
    expect(decodeSince({ events: [ev('poll', { id: 'm', question: 'q' }, 6), delta] }, 'ws:c1')).toMatchObject({ snapshot: false, events: [{ seq: 5 }] });
  });

  it('takes only a path of the files of this server as a ticket', () => {
    const t = 'A'.repeat(43);
    expect(decodeTicket({ url: `/api/app/files/${t}` })).toEqual({ url: `/api/app/files/${t}` });
    expect(decodeTicket({ url: `https://evil.example/api/app/files/${t}` })).toBeNull();
    expect(decodeTicket({ url: `/api/app/files/../../x` })).toBeNull();
    expect(decodeUpload({ file: 'ws:u1', url: `/api/app/files/${t}` })).toEqual({ file: 'ws:u1', url: `/api/app/files/${t}` });
  });
});

describe('the quote of a reply', () => {
  const item = (over: Record<string, unknown>) => ({ id: 'c2', author: 'person', member: 7, name: 'Bob', text: 'why?', replyTo: 'm1', buttons: [], files: [], at: '2026-12-15T10:00:00Z', editedAt: null, ...over });

  it('is taken from a reply of the history and of a live event', () => {
    expect(decodePage({ items: [item({ quote: 'second step' })], next: null })?.items[0]?.quote).toBe('second step');
    const live = decodeEvent({ chat: 'ws:c1', seq: 3, type: 'message', payload: { id: 'c2', from: 'p7', member: 7, name: 'Bob', text: 'why?', reply_to: 'm1', quote: 'step', files: [] } });
    expect(live !== null && live.type === 'message' ? live.message.quote : null).toBe('step');
  });

  it('is left out where there is no reply, an empty one or not a string', () => {
    expect(decodePage({ items: [item({ replyTo: null, quote: 'x' })], next: null })?.items[0]).not.toHaveProperty('quote');
    expect(decodePage({ items: [item({ quote: '' })], next: null })?.items[0]).not.toHaveProperty('quote');
    expect(decodePage({ items: [item({ quote: 5 })], next: null })?.items[0]).not.toHaveProperty('quote');
  });

  it('notices that the open nodes of the list changed on another device', () => {
    expect(decodeNotice('sidebar.changed', { version: 4 })).toEqual({ type: 'sidebar.changed', version: 4 });
    expect(decodeNotice('sidebar.changed', { version: 'x' })).toBeNull();
  });
});
