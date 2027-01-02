// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { AppClient, trimJoined, type AppClientListener, type Outgoing } from '../../src/protocol/client.js';
import type { Clock, Dial, LinkEvents } from '../../src/protocol/connection.js';
import type { ChatEvent } from '../../src/protocol/events.js';
import { RpcError } from '../../src/protocol/rpc.js';

type Call = { id: number; method: string; params?: Record<string, unknown> };
type Answer = { result?: unknown; error?: { code: number; message: string } } | 'hang';

const HELLO = { protocol: 1, epoch: 'e1', member: { id: 3, name: 'Ann' }, messengers: ['ws'], limits: { text: 65536, files: 10, page: 100, chats: 500 }, rights: { agentOwner: false } };
const flush = () => new Promise(r => setTimeout(r, 0));

function harness(answer: (call: Call) => Answer = () => ({ result: {} })) {
  const links: { ev: LinkEvents; calls: Call[]; closed: boolean }[] = [];
  const timers: { ms: number; fn: () => void; live: boolean }[] = [];
  const clock: Clock = { later: (ms, fn) => { const t = { ms, fn, live: true }; timers.push(t); return () => { t.live = false; }; } };
  const seen = { events: [] as [ChatEvent, boolean][], snapshots: [] as string[], states: [] as string[], sent: [] as string[], refused: [] as string[], ready: 0 };
  const listener: AppClientListener = {
    state: (s) => seen.states.push(s),
    ready: () => { seen.ready++; },
    event: (e, replayed) => seen.events.push([e, replayed]),
    snapshot: (c) => seen.snapshots.push(c),
    sent: (o, r) => seen.sent.push(`${o.clientId}:${r.ack}:${r.duplicate}`),
    refused: (o, e) => seen.refused.push(`${o.clientId}:${e.code}`),
  };
  const dial: Dial = (_url, _key, ev) => {
    const link = { ev, calls: [] as Call[], closed: false };
    links.push(link);
    return {
      send: (text) => {
        if (link.closed) {
          return false;
        }
        const call = JSON.parse(text) as Call;
        link.calls.push(call);
        const a = answer(call);
        if (a !== 'hang') {
          setTimeout(() => { if (!link.closed) { ev.message(JSON.stringify({ jsonrpc: '2.0', id: call.id, ...a })); } }, 0);
        }
        return true;
      },
      close: () => { link.closed = true; },
    };
  };
  let n = 0;
  const client = new AppClient({ dial, listener, clock, newId: () => `id${++n}` });
  const push = (link: number, params: unknown, method = 'chat.event') => links[link]!.ev.message(JSON.stringify({ jsonrpc: '2.0', method, params }));
  /** the link breaks; the client dials again after the pause */
  const breakLink = (link: number) => {
    links[link]!.closed = true;
    links[link]!.ev.closed();
    timers.filter(t => t.live && t.ms === 1000).pop()!.fn();
  };
  return { client, links, timers, seen, push, breakLink };
}

const event = (seq: number | null, type: string, payload: Record<string, unknown>, chat = 'ws:c1') => ({ chat, ...(seq === null ? {} : { seq }), type, payload });
const texts = (seen: { events: [ChatEvent, boolean][] }) => seen.events.map(([e]) => (e.type === 'stream.delta' ? `${e.seq}:${e.text}` : `${e.seq}:${e.type}`));

describe('AppClient', () => {
  it('says hello on every link, then hands over checked events of the followed chats once each', async () => {
    const h = harness(c => (c.method === 'app.hello' ? { result: HELLO } : { result: {} }));
    h.client.follow('ws:c1');
    h.client.start('wss://a/connect/ws');
    h.links[0]!.ev.open();
    await flush();
    expect(h.links[0]!.calls.map(c => c.method)).toEqual(['app.hello']);
    expect(h.client.hello).toEqual({ ...HELLO, features: [], runLinks: [], tabLinks: [], manage: [] });
    h.push(0, event(1, 'stream.start', { stream: 's', text: '' }));
    h.push(0, event(2, 'stream.delta', { stream: 's', text: 'a' }));
    h.push(0, event(2, 'stream.delta', { stream: 's', text: 'a' }));
    h.push(0, event(3, 'stream.delta', { stream: 's', text: 7 }));
    h.push(0, event(null, 'typing', {}));
    h.push(0, event(9, 'location', { id: 'm' }));
    expect(texts(h.seen)).toEqual(['1:stream.start', '2:a', 'null:typing']);
    expect(h.client.lastSeq('ws:c1')).toBe(2);
  });

  // spec: brief/client-app.md#чтения-разделов-управления (main repository)
  it('names the language of the interface in the reads of management and of the commands, and nowhere else', async () => {
    const calls: Call[] = [];
    const client = new AppClient({
      lang: () => 'ru', newId: () => 'id1',
      listener: { state: () => undefined, ready: () => undefined, event: () => undefined, snapshot: () => undefined, sent: () => undefined, refused: () => undefined },
      dial: (_url, _key, ev) => {
        setTimeout(() => ev.open(), 0);
        return {
          send: (text) => {
            const call = JSON.parse(text) as Call;
            calls.push(call);
            setTimeout(() => ev.message(JSON.stringify({ jsonrpc: '2.0', id: call.id, result: call.method === 'app.hello' ? HELLO : {} })), 0);
            return true;
          },
          close: () => undefined,
        };
      },
    });
    client.start('wss://a/connect/ws');
    await flush();
    await flush();
    await Promise.allSettled([client.commands(), client.manage({ kind: 'agent', section: 'models' }, k => k), client.manage({ kind: 'skills', project: 3 }, k => k), client.devices(), client.chats()]);
    const langOf = (method: string) => (calls.find(c => c.method === method)?.params as { lang?: string } | undefined)?.lang;
    expect(['commands.list', 'manage.agent', 'manage.skills'].map(langOf)).toEqual(['ru', 'ru', 'ru']);
    expect(['app.hello', 'devices.list', 'chats.list'].map(langOf)).toEqual([undefined, undefined, undefined]);
    client.stop();
  });

  it('replays what a broken link missed, without a duplicate of a live event that raced the replay', async () => {
    let link = 0;
    const h = harness(c => {
      if (c.method === 'app.hello') {
        return { result: HELLO };
      }
      if (c.method === 'chat.since') {
        expect(c.params).toEqual({ chat: 'ws:c1', seq: 2, epoch: 'e1' });
        // a live event comes before the answer of the replay
        h.push(link, event(4, 'stream.delta', { stream: 's', text: 'c' }));
        return { result: { events: [event(3, 'stream.delta', { stream: 's', text: 'b' }), event(4, 'stream.delta', { stream: 's', text: 'c' })] } };
      }
      return { result: {} };
    });
    h.client.follow('ws:c1', 2, 'e1');
    h.client.start('wss://a/connect/ws');
    h.links[0]!.ev.open();
    await flush();
    link = 1;
    h.breakLink(0);
    h.links[1]!.ev.open();
    await flush();
    await flush();
    h.push(1, event(5, 'stream.delta', { stream: 's', text: 'd' }));
    expect(texts(h.seen)).toEqual(['3:b', '4:c', '5:d']);
    expect(h.seen.events.map(([, r]) => r)).toEqual([true, true, false]);
  });

  /** a client that followed ws:c1 at seq 2 and got 3 'b' and 4 'c' of stream s from the replay of its second link */
  async function replayedTo4() {
    const h = harness(c => {
      if (c.method === 'app.hello') {
        return { result: HELLO };
      }
      if (c.method === 'chat.since') {
        return { result: { events: [event(3, 'stream.delta', { stream: 's', text: 'b' }), event(4, 'stream.delta', { stream: 's', text: 'c' })] } };
      }
      return { result: {} };
    });
    h.client.follow('ws:c1', 2, 'e1');
    h.client.start('wss://a/connect/ws');
    h.links[0]!.ev.open();
    await flush();
    h.breakLink(0);
    h.links[1]!.ev.open();
    await flush();
    await flush();
    return h;
  }

  it('takes from a joined live delta exactly the parts the replay already gave', async () => {
    const h = await replayedTo4();
    // pending in the outbox of the server while it answered the replay: 3, 4 and 5 joined
    h.push(1, event(5, 'stream.delta', { stream: 's', text: 'bcd', from: 3 }));
    h.push(1, event(6, 'stream.delta', { stream: 's', text: 'e' }));
    expect(texts(h.seen)).toEqual(['3:b', '4:c', '5:d', '6:e']);
    expect(h.seen.events[2]![0]).toMatchObject({ from: 5 });
  });

  it('passes a joined delta that starts after what the client has, and one without from, as they are', async () => {
    const h = await replayedTo4();
    h.push(1, event(6, 'stream.delta', { stream: 's', text: 'de', from: 5 }));
    h.push(1, event(7, 'stream.delta', { stream: 's', text: 'f' }));
    expect(texts(h.seen)).toEqual(['3:b', '4:c', '6:de', '7:f']);
    expect(h.seen.events.slice(2).map(([e]) => (e.type === 'stream.delta' ? e.from : 0))).toEqual([5, 7]);
  });

  it('leaves the draft as it is until the end of the stream when the parts do not match', async () => {
    const h = await replayedTo4();
    h.push(1, event(5, 'stream.delta', { stream: 's', text: 'XYd', from: 3 }));
    h.push(1, event(6, 'stream.delta', { stream: 's', text: 'e' }));
    h.push(1, event(7, 'stream.stop', { stream: 's', text: 'bcde', message: 'm1' }));
    h.push(1, event(8, 'stream.delta', { stream: 't', text: 'new' }));
    expect(texts(h.seen)).toEqual(['3:b', '4:c', '7:stream.stop', '8:new']);
    expect(h.client.lastSeq('ws:c1')).toBe(8);
  });

  it('asks for a snapshot when the server cannot replay, when its epoch changed, and for a chat with no number', async () => {
    let epoch = 'e1';
    const h = harness(c => {
      if (c.method === 'app.hello') {
        return { result: { ...HELLO, epoch } };
      }
      if (c.method === 'chat.since') {
        return { result: { snapshot: true } };
      }
      return { result: {} };
    });
    h.client.follow('ws:c1', 5, 'e1');
    h.client.follow('ws:c2');
    h.client.start('wss://a/connect/ws');
    h.links[0]!.ev.open();
    await flush();
    expect(h.seen.snapshots).toEqual([]);
    h.breakLink(0);
    h.links[1]!.ev.open();
    await flush();
    await flush();
    expect(h.seen.snapshots.sort()).toEqual(['ws:c1', 'ws:c2']);
    expect(h.client.lastSeq('ws:c1')).toBeNull();

    h.client.follow('ws:c1', 9, 'e1');
    h.seen.snapshots.length = 0;
    epoch = 'e2';
    h.breakLink(1);
    h.links[2]!.ev.open();
    await flush();
    expect(h.links[2]!.calls.map(c => c.method)).toEqual(['app.hello']);
    expect(h.seen.snapshots.sort()).toEqual(['ws:c1', 'ws:c2']);
  });

  it('sends a draft again with the same clientId after a broken link, and the receipt ends it', async () => {
    const submits: Record<string, unknown>[] = [];
    let first = true;
    const h = harness(c => {
      if (c.method === 'app.hello') {
        return { result: HELLO };
      }
      if (c.method === 'chat.submit') {
        submits.push(c.params!);
        if (first) {
          first = false;
          return 'hang';
        }
        return { result: { ack: 'c7', duplicate: true } };
      }
      return { result: {} };
    });
    h.client.start('wss://a/connect/ws');
    h.links[0]!.ev.open();
    await flush();
    const receipt = h.client.submit({ chat: 'ws:c1', text: 'hi', files: ['ws:u1'], replyTo: 'm1' });
    expect(h.client.pending().map(o => o.clientId)).toEqual(['id1']);
    h.breakLink(0);
    h.links[1]!.ev.open();
    await flush();
    await flush();
    await expect(receipt).resolves.toEqual({ ack: 'c7', duplicate: true });
    expect(submits).toEqual([
      { chat: 'ws:c1', text: 'hi', clientId: 'id1', files: [{ file: 'ws:u1' }], replyTo: 'm1' },
      { chat: 'ws:c1', text: 'hi', clientId: 'id1', files: [{ file: 'ws:u1' }], replyTo: 'm1' },
    ]);
    expect(h.seen.sent).toEqual(['id1:c7:true']);
    expect(h.client.pending()).toEqual([]);
  });

  it('keeps the clientId of a prepared draft, takes a receipt event, and ends a send the server refuses', async () => {
    const h = harness(c => {
      if (c.method === 'app.hello') {
        return { result: HELLO };
      }
      if (c.method === 'chat.submit') {
        return c.params!.chat === 'ws:c9' ? { error: { code: -32004, message: 'not_found' } } : 'hang';
      }
      return { result: {} };
    });
    h.client.start('wss://a/connect/ws');
    h.links[0]!.ev.open();
    await flush();
    const outgoing: Outgoing = h.client.prepare({ chat: 'ws:c1', text: 'x' });
    const a = h.client.submit(outgoing);
    const again = h.client.submit(outgoing);
    expect(again).toBe(a);
    h.push(0, event(null, 'ack', { id: 'c8', clientId: outgoing.clientId }));
    await expect(a).resolves.toEqual({ ack: 'c8', duplicate: false });

    const refused = h.client.submit({ chat: 'ws:c9', text: 'x' });
    await expect(refused).rejects.toBeInstanceOf(RpcError);
    expect(h.seen.refused).toEqual(['id2:-32004']);
    expect(h.client.pending()).toEqual([]);
  });

  it('calls the typed methods and refuses an answer of a wrong shape', async () => {
    const t = 'B'.repeat(43);
    const h = harness(c => {
      switch (c.method) {
        case 'app.hello': return { result: HELLO };
        case 'chats.list': return { result: { items: [{ id: 'ws:c1', kind: 'private', project: null, title: 'A', archived: false, canWrite: true }] } };
        case 'chats.rename': return { result: { ok: true } };
        case 'chat.stop': return { result: { stopped: 'yes' } };
        case 'files.get': return { result: { url: `/api/app/files/${t}` } };
        case 'layout.put': return { result: { version: 4 } };
        case 'chats.delete': return { result: { deleted: ['ws:c1'], refused: [{ chat: 'ws:c9', reason: 'not_found' }] } };
        default: return { result: {} };
      }
    });
    h.client.start('wss://a/connect/ws');
    h.links[0]!.ev.open();
    await flush();
    await expect(h.client.deleteChats(['ws:c1', 'ws:c9'])).resolves.toEqual({ deleted: ['ws:c1'], refused: [{ chat: 'ws:c9', reason: 'not_found' }] });
    h.links[0]!.calls.splice(1, 1);
    await expect(h.client.chats(false)).resolves.toMatchObject([{ id: 'ws:c1', kind: 'private' }]);
    await expect(h.client.renameChat('ws:c1', 'B')).resolves.toBeUndefined();
    await expect(h.client.stopRun('ws:c1')).rejects.toThrow('chat.stop: an answer of a wrong shape');
    await expect(h.client.fileUrl('ws:c1', 'm1')).resolves.toEqual({ url: `/api/app/files/${t}` });
    await expect(h.client.putLayout(null, { schema: 1, panes: [], tree: {} })).resolves.toBe(4);
    expect(h.links[0]!.calls.slice(1).map(c => [c.method, c.params])).toEqual([
      ['chats.list', { archived: false }], ['chats.rename', { chat: 'ws:c1', title: 'B' }], ['chat.stop', { chat: 'ws:c1' }],
      ['files.get', { chat: 'ws:c1', file: 'm1' }], ['layout.put', { project: null, layout: { schema: 1, panes: [], tree: {} } }],
    ]);
  });

  it('reads the projects from the frame that answers chat.send', async () => {
    const h = harness(c => {
      if (c.method === 'app.hello') {
        return { result: HELLO };
      }
      if (c.method === 'chat.send') {
        setTimeout(() => h.push(0, { chat: '', type: 'projects', payload: { items: [{ id: 2, name: 'P', goal: '', status: 'active', access: 'own' }, { id: 'x' }] } }), 0);
        return { result: true };
      }
      return { result: {} };
    });
    h.client.start('wss://a/connect/ws');
    h.links[0]!.ev.open();
    await flush();
    await expect(h.client.projects()).resolves.toEqual([{ id: 2, name: 'P', goal: '', status: 'active', access: 'own' }]);
    expect(h.links[0]!.calls.at(-1)).toMatchObject({ method: 'chat.send', params: { type: 'projects' } });
  });

  it('asks the projects after the hello when they are asked while the link is up but not greeted', async () => {
    let greet: (() => void) | null = null;
    const h = harness((c) => {
      if (c.method === 'app.hello') {
        setTimeout(() => {
          greet = () => h.links[0]!.ev.message(JSON.stringify({ jsonrpc: '2.0', id: c.id, result: { ...HELLO, features: ['project'] } }));
        }, 0);
        return 'hang';
      }
      if (c.method === 'projects.list') {
        return { result: { items: [{ id: 3, name: 'Q', goal: '', status: 'active', access: 'own' }] } };
      }
      return { result: {} };
    });
    h.client.start('wss://a/connect/ws');
    h.links[0]!.ev.open();
    await flush();
    const projects = h.client.projects();
    await flush();
    expect(h.links[0]!.calls.map(c => c.method)).not.toContain('chat.send');
    greet!();
    await expect(projects).resolves.toEqual([{ id: 3, name: 'Q', goal: '', status: 'active', access: 'own' }]);
  });

  it('drops a link whose server does not answer the hello', async () => {
    const h = harness(c => (c.method === 'app.hello' ? { result: { protocol: 'x' } } : { result: {} }));
    h.client.start('wss://a/connect/ws');
    h.links[0]!.ev.open();
    await flush();
    await flush();
    expect(h.links[0]!.closed).toBe(true);
    expect(h.seen.states.at(-1)).toBe('offline');
  });
});

describe('AppClient on a link that stops answering', () => {
  const online = (answer: (c: Call) => Answer) => harness(c => (c.method === 'app.hello' ? { result: HELLO } : answer(c)));
  const fire = (h: ReturnType<typeof harness>, ms: number) => {
    const t = h.timers.filter(x => x.live && x.ms === ms);
    expect(t.length, `a timer of ${ms} ms`).toBeGreaterThan(0);
    t[0]!.live = false;
    t[0]!.fn();
  };

  it('drops the link when the replay is not answered, and replays again on the next one', async () => {
    let first = true;
    const h = online(c => {
      if (c.method === 'chat.since') {
        if (first) {
          first = false;
          return 'hang';
        }
        return { result: { events: [event(3, 'stream.delta', { stream: 's', text: 'b' })] } };
      }
      return { result: {} };
    });
    h.client.follow('ws:c1', 2, 'e1');
    h.client.start('wss://a/connect/ws');
    h.links[0]!.ev.open();
    await flush();
    h.breakLink(0);
    h.links[1]!.ev.open();
    await flush();
    h.push(1, event(3, 'stream.delta', { stream: 's', text: 'b' }));
    fire(h, 30_000);
    await flush();
    expect(h.links[1]!.closed).toBe(true);
    expect(h.seen.states.at(-1)).toBe('offline');
    fire(h, 1000);
    h.links[2]!.ev.open();
    await flush();
    await flush();
    expect(texts(h.seen)).toEqual(['3:b']);
  });

  it('drops the link when a send is not answered, and sends it again with the same clientId', async () => {
    const ids: unknown[] = [];
    const h = online(c => {
      if (c.method === 'chat.submit') {
        ids.push(c.params!.clientId);
        return ids.length === 1 ? 'hang' : { result: { ack: 'c1', duplicate: true } };
      }
      return { result: {} };
    });
    h.client.start('wss://a/connect/ws');
    h.links[0]!.ev.open();
    await flush();
    const receipt = h.client.submit({ chat: 'ws:c1', text: 'x' });
    fire(h, 30_000);
    await flush();
    expect(h.links[0]!.closed).toBe(true);
    fire(h, 1000);
    h.links[1]!.ev.open();
    await flush();
    await flush();
    await expect(receipt).resolves.toEqual({ ack: 'c1', duplicate: true });
    expect(ids).toEqual(['id1', 'id1']);
  });

  it('checks a quiet link every ping and drops it when the check is not answered in pong', async () => {
    let answer = true;
    const h = online(c => (c.method === 'app.ping' ? (answer ? { error: { code: -32601, message: 'method not found' } } : 'hang') : { result: {} }));
    h.client.usePolicy({ ping: 20, pong: 5 });
    h.client.start('wss://a/connect/ws');
    h.links[0]!.ev.open();
    await flush();
    fire(h, 20_000);
    await flush();
    expect(h.links[0]!.calls.at(-1)?.method).toBe('app.ping');
    expect(h.links[0]!.closed).toBe(false);
    answer = false;
    fire(h, 20_000);
    fire(h, 5_000);
    await flush();
    expect(h.links[0]!.closed).toBe(true);
    expect(h.seen.states.at(-1)).toBe('offline');
  });

  it('waits longer each time a server refuses the hello', async () => {
    const h = harness(() => ({ error: { code: -32603, message: 'no' } }));
    h.client.start('wss://a/connect/ws');
    h.links[0]!.ev.open();
    await flush();
    await flush();
    fire(h, 1000);
    h.links[1]!.ev.open();
    await flush();
    await flush();
    expect(h.timers.filter(t => t.live).map(t => t.ms)).toContain(2000);
  });
});

describe('AppClient with a pending device', () => {
  it('says no hello and makes no call while the device waits for approval', async () => {
    const h = harness(c => (c.method === 'app.hello' ? { result: HELLO } : { result: {} }));
    h.client.start('wss://a/connect/ws');
    h.links[0]!.ev.open('pending');
    await flush();
    expect(h.client.state).toBe('pending');
    expect(h.seen.states.at(-1)).toBe('pending');
    expect(h.links[0]!.calls).toEqual([]);
    const sent = h.client.submit({ chat: 'ws:c1', text: 'x' });
    await flush();
    expect(h.links[0]!.calls).toEqual([]);
    // approved: the server closes the pending session, the next link is let in
    h.links[0]!.closed = true;
    h.links[0]!.ev.closed();
    h.timers.filter(t => t.live && t.ms === 1000).pop()!.fn();
    h.links[1]!.ev.open();
    await flush();
    expect(h.links[1]!.calls.map(c => c.method)).toEqual(['app.hello', 'chat.submit']);
    void sent.catch(() => undefined);
  });
});

describe('AppClient numbers with their epoch', () => {
  it('replays with the epoch of the seq, and asks for a snapshot when it is not the server epoch or is unknown', async () => {
    const since: unknown[] = [];
    let epoch = 'e1';
    const h = harness(c => {
      if (c.method === 'app.hello') {
        return { result: { ...HELLO, epoch } };
      }
      if (c.method === 'chat.since') {
        since.push(c.params);
        return { result: { events: [] } };
      }
      return { result: {} };
    });
    h.client.follow('ws:c1', 4, 'e0');
    h.client.follow('ws:c2', 7);
    h.client.follow('ws:c3');
    h.client.start('wss://a/connect/ws');
    h.links[0]!.ev.open();
    await flush();
    expect(h.seen.snapshots.sort()).toEqual(['ws:c1', 'ws:c2']);
    expect(since).toEqual([]);
    h.push(0, event(8, 'status', { status: 'idle' }, 'ws:c3'));
    expect(h.client.position('ws:c3')).toEqual({ seq: 8, epoch: 'e1' });
    epoch = 'e1';
    h.breakLink(0);
    h.links[1]!.ev.open();
    await flush();
    expect(since).toEqual([{ chat: 'ws:c3', seq: 8, epoch: 'e1' }]);
  });
});

describe('AppClient answers of chat.send', () => {
  it('keeps an error of a press apart from a request of the projects', async () => {
    const h = harness(c => {
      if (c.method === 'app.hello') {
        return { result: HELLO };
      }
      if (c.method === 'chat.send') {
        const p = c.params!;
        setTimeout(() => {
          h.push(0, p.type === 'projects'
            ? { chat: '', type: 'projects', payload: { items: [{ id: 2, name: 'P', goal: '', status: 'active', access: 'own' }] } }
            : { chat: '', type: 'error', payload: { message: 'callback: data' } });
          h.links[0]!.ev.message(JSON.stringify({ jsonrpc: '2.0', id: c.id, result: true }));
        }, 0);
        return 'hang';
      }
      return { result: {} };
    });
    h.client.start('wss://a/connect/ws');
    h.links[0]!.ev.open();
    await flush();
    const press = h.client.press('m1', 'x');
    const projects = h.client.projects();
    await expect(press).rejects.toMatchObject({ message: 'callback: data' });
    await expect(projects).resolves.toEqual([{ id: 2, name: 'P', goal: '', status: 'active', access: 'own' }]);
  });
});

describe('trimJoined', () => {
  const d = (seq: number, text: string, stream = 's', from = seq) => ({ chat: 'c', seq, type: 'stream.delta' as const, stream, text, from });
  const parts = (...events: ReturnType<typeof d>[]) => new Map(events.map(x => [x.seq, x]));
  it('takes the known parts from the start, or gives up', () => {
    expect(trimJoined(d(5, 'bcd', 's', 3), 4, parts(d(3, 'b'), d(4, 'c')))).toBe('d');
    expect(trimJoined(d(5, 'bcd', 's', 3), 4, parts(d(4, 'c')))).toBeNull();
    expect(trimJoined(d(5, 'bcd', 's', 3), 4, parts(d(3, 'b'), d(4, 'c', 'other')))).toBeNull();
    expect(trimJoined(d(5, 'bcd', 's', 3), 4, undefined)).toBeNull();
    expect(trimJoined(d(5, 'xyz', 's', 3), 4, parts(d(3, 'b'), d(4, 'c')))).toBeNull();
  });
});
