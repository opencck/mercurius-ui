import { describe, expect, it, vi } from 'vitest';
import type { Dial, LinkEvents } from '../../src/protocol/index.js';
import { liveStream, pendingOf } from '../../src/state/index.js';
import { createSession, personalChat } from '../../src/app/session.js';
import { memoryOfflineStore } from '../../src/app/offline.js';

type Call = { id: number; method: string; params?: Record<string, unknown> };
type Handler = (params: Record<string, unknown>) => unknown;

const HELLO = {
  protocol: 1, epoch: 'e1', member: { id: 5, name: 'Ann' }, messengers: ['telegram'],
  limits: { text: 10, files: 10, page: 100, chats: 50 }, rights: { agentOwner: true },
};

/** An agent on the other end of a dial: answers calls by method, refuses the rest with -32601. */
function fakeAgent(handlers: Record<string, Handler>, status?: string) {
  const calls: Call[] = [];
  let events: LinkEvents | null = null;
  let up = true;
  const dial: Dial = (_url, _key, ev) => {
    events = ev;
    queueMicrotask(() => ev.open(status));
    return {
      send(text) {
        if (!up) {
          return false;
        }
        const call = JSON.parse(text) as Call;
        calls.push(call);
        const handler = handlers[call.method];
        queueMicrotask(() => {
          if (handler === undefined) {
            ev.message(JSON.stringify({ jsonrpc: '2.0', id: call.id, error: { code: -32601, message: 'method not found' } }));
            return;
          }
          try {
            ev.message(JSON.stringify({ jsonrpc: '2.0', id: call.id, result: handler(call.params ?? {}) }));
          } catch (e) {
            ev.message(JSON.stringify({ jsonrpc: '2.0', id: call.id, error: { code: -32003, message: (e as Error).message } }));
          }
        });
        return true;
      },
      close() {
        events = null;
      },
    };
  };
  return {
    dial,
    calls,
    notify(method: string, params: unknown) {
      events?.message(JSON.stringify({ jsonrpc: '2.0', method, params }));
    },
    breakLink() {
      const ev = events;
      events = null;
      ev?.closed();
    },
    setUp(v: boolean) {
      up = v;
    },
  };
}

const settle = async () => {
  for (let i = 0; i < 10; i++) {
    await new Promise(r => setTimeout(r, 0));
  }
};
const instant = { later: (_ms: number, fn: () => void) => { const t = setTimeout(fn, 0); return () => clearTimeout(t); } };

describe('the session of a carrier', () => {
  it('greets, lists the chats, loads a chat and applies its live events', async () => {
    const chat = personalChat(5);
    const agent = fakeAgent({
      'app.hello': () => HELLO,
      'chats.list': () => ({ items: [{ id: 'app:1', kind: 'private', project: null, title: 'Plans', archived: false, lastMessageAt: null, canWrite: true, messenger: null }] }),
      'chat.history': (p) => ({ items: p.chat === chat ? [{ id: 'm1', author: 'bot', text: 'Hello', at: '2026-12-10T10:00:00Z' }] : [], next: null }),
    });
    const session = createSession({ dial: agent.dial, server: 'https://a.example' });
    session.start('wss://a.example/connect/ws');
    await session.open(chat);
    await settle();

    expect(agent.calls.map(c => c.method)).toEqual(expect.arrayContaining(['app.hello', 'chats.list', 'chat.history']));
    expect(session.agent.value.connection).toBe('online');
    expect(session.agent.value.member).toEqual({ id: 5, name: 'Ann' });
    expect(Object.keys(session.agent.value.chats)).toEqual(['app:1']);
    expect(session.agent.value.conversations[chat]!.messages.map(m => m.text)).toEqual(['Hello']);

    agent.notify('chat.event', { chat, seq: 1, type: 'stream.start', payload: { stream: 's1', text: 'Wor' } });
    agent.notify('chat.event', { chat, seq: 2, type: 'stream.delta', payload: { stream: 's1', text: 'king' } });
    expect(liveStream(session.agent.value.conversations[chat]!)?.text).toBe('Working');
    agent.notify('chat.event', { chat, seq: 3, type: 'stream.stop', payload: { stream: 's1', text: 'Done', message: 'm2' } });
    expect(session.agent.value.conversations[chat]!.messages.map(m => [m.id, m.text, m.author])).toEqual([['m1', 'Hello', 'bot'], ['m2', 'Done', 'bot']]);
    session.stop();
  });

  // spec: brief/client-app.md#пределы-частоты-в-клиенте (main repository)
  it('does not read a chat and its header again when it is opened again a moment later', async () => {
    const chat = personalChat(5);
    let at = 1_000_000;
    const agent = fakeAgent({
      'app.hello': () => ({ ...HELLO, features: ['info', 'marks'] }),
      'chats.list': () => ({ items: [] }),
      'chat.history': () => ({ items: [], next: null }),
      'chat.info': () => ({ project: null, model: 'm', effort: null, usage: null }),
      'chats.read': () => ({ ok: true }),
      'chats.limit': () => { throw new Error('x'); },
    });
    const session = createSession({ dial: agent.dial, server: 'https://a.example', now: () => at });
    session.start('wss://a.example/connect/ws');
    await settle();
    await session.open(chat);
    await session.chatInfo(chat);
    session.close(chat);
    at += 5000;
    await session.open(chat);
    await session.chatInfo(chat);
    await settle();
    const count = (m: string) => agent.calls.filter(c => c.method === m).length;
    expect(count('chat.history')).toBe(1);
    expect(count('chat.info')).toBe(1);
    at += 20000;
    await session.open(chat);
    session.forgetInfo(chat);
    await session.chatInfo(chat);
    await settle();
    expect(count('chat.history'), 'a while later it is read again').toBe(2);
    expect(count('chat.info'), 'a changed header is read again').toBe(2);
    session.stop();
  });

  // spec: brief/client-app.md#подробности-шага (main repository)
  it('asks for what is behind a step once, and again only when the question itself failed', async () => {
    const answers: Record<number, () => unknown> = {
      1: () => ({ files: [], command: 'ls', exit: 0, output: ['a'], total: 1 }),
      2: () => { throw new Error('not_found'); },
      3: () => { throw new Error('too many requests'); },
    };
    const agent = fakeAgent({ 'app.hello': () => ({ ...HELLO, features: ['steps'] }), 'chats.list': () => ({ items: [] }), 'chat.step': p => answers[p.step as number]!() });
    const session = createSession({ dial: agent.dial, server: 'https://a.example' });
    expect(await session.stepDetail('c', 1), 'an older server is not asked').toBeNull();
    session.start('wss://a.example/connect/ws');
    await settle();
    const got = [];
    for (const n of [1, 1, 2, 2, 3, 3]) {
      got.push((await session.stepDetail('c', n))?.command ?? null);
    }
    expect(got).toEqual(['ls', 'ls', null, null, null, null]);
    expect(agent.calls.filter(c => c.method === 'chat.step').map(c => c.params?.step)).toEqual([1, 2, 3, 3]);
    session.stop();
  });

  it('reads the steps of a run by its number from an agent that can', async () => {
    const step = { step: 's3', state: 'done', tool: 'write_file', kind: 'edit', target: 'a.ts', note: '+1 −0', detail: 3 };
    const answers = (features: string[]) => fakeAgent({
      'app.hello': () => ({ ...HELLO, features }), 'chats.list': () => ({ items: [] }),
      'run.steps': p => { if (p.run !== 7) { throw new Error('not_found'); } return { run: 7, chat: 'telegram:42', going: true, steps: [step, { ...step, step: 'r1', state: 'running', detail: null }] }; },
      'run.step': () => ({ files: [], command: 'ls', exit: 0, output: ['a'], total: 1 }),
    });
    const [old, agent] = [answers(['steps']), answers(['steps', 'runs'])];
    for (const a of [old, agent]) {
      const session = createSession({ dial: a.dial, server: 'https://a.example' });
      session.start('wss://a.example/connect/ws');
      await settle();
      const got = await session.runSteps(7);
      expect(got === null ? null : [got.chat, got.going, got.steps.map(s => `${s.id} ${s.state}`)]).toEqual(a === old ? null : ['telegram:42', true, ['s3 done', 'r1 running']]);
      expect(await session.runSteps(8)).toBeNull();
      expect((await session.runStep(7, 3))?.command ?? null).toBe(a === old ? null : 'ls');
      session.stop();
    }
    expect(old.calls.filter(c => c.method.startsWith('run.'))).toEqual([]);
    expect(agent.calls.find(c => c.method === 'run.step')?.params).toEqual({ run: 7, step: 3, full: true });
  });

  it('sends with a clientId, and a retry after a refusal reuses it', async () => {
    const chat = personalChat(5);
    let refuse = true;
    const agent = fakeAgent({
      'app.hello': () => HELLO,
      'chats.list': () => ({ items: [] }),
      'chat.history': () => ({ items: [], next: null }),
      'chat.submit': () => {
        if (refuse) {
          throw new Error('archived');
        }
        return { ack: 'm9', duplicate: false };
      },
    });
    const session = createSession({ dial: agent.dial, server: 'https://a.example', newId: () => 'c-1' });
    session.start('wss://a.example/connect/ws');
    await session.open(chat);
    await settle();

    expect(session.send(chat, '   ')).toBe(false);
    expect(session.send(chat, 'x'.repeat(11))).toBe(false);
    expect(session.send(chat, 'hi')).toBe(true);
    await settle();
    expect(pendingOf(session.agent.value, chat)).toMatchObject([{ clientId: 'c-1', status: 'failed', error: 'archived' }]);

    refuse = false;
    session.retry('c-1');
    await settle();
    const submits = agent.calls.filter(c => c.method === 'chat.submit');
    expect(submits.map(c => c.params?.clientId)).toEqual(['c-1', 'c-1']);
    expect(pendingOf(session.agent.value, chat)).toMatchObject([{ status: 'sent', ack: 'm9' }]);
    // the message shows: the send is done
    agent.notify('chat.event', { chat, seq: 1, type: 'message', payload: { id: 'm9', from: 'ws', member: 5, name: 'Ann', text: 'hi' } });
    expect(pendingOf(session.agent.value, chat)).toEqual([]);
    session.stop();
  });

  it('loads the shown chat again after a reconnect it cannot replay', async () => {
    const chat = personalChat(5);
    let pages = 0;
    const agent = fakeAgent({
      'app.hello': () => HELLO,
      'chats.list': () => ({ items: [] }),
      'chat.history': () => {
        pages++;
        return { items: [], next: null };
      },
    });
    const session = createSession({ dial: agent.dial, server: 'https://a.example', clock: instant });
    session.start('wss://a.example/connect/ws');
    await session.open(chat);
    await settle();
    expect(pages).toBe(1);

    agent.breakLink();
    await settle();
    await settle();
    expect(session.agent.value.connection).toBe('online');
    expect(pages).toBe(2);
    session.stop();
  });

  it('refreshes the list when the agent says the chats changed, and tells a refused call', async () => {
    let lists = 0;
    const agent = fakeAgent({
      'app.hello': () => HELLO,
      'chats.list': () => {
        lists++;
        return { items: [] };
      },
      'chat.stop': () => {
        throw new Error('not yours');
      },
      'chats.share': () => {
        throw new Error('busy');
      },
      'chats.rename': () => ({ ok: true }),
    });
    const session = createSession({ dial: agent.dial, server: 'https://a.example' });
    session.start('wss://a.example/connect/ws');
    await settle();
    agent.notify('chats.changed', {});
    await settle();
    expect(lists).toBe(2);

    await session.stopRun('app:1');
    expect(session.error.value).toBe('not yours');
    expect(await session.shareChat('ws:c1')).toBe(false);
    expect(session.error.value, 'in words, not the code of the refusal').toContain('The agent works in this chat now');
    expect(await session.renameChat('ws:c1', 'Draft')).toBe(true);
    expect(session.error.value, 'a refusal told before is over').toBe('');
    session.stop();
  });

  // spec: brief/client-app.md#отзыв-сообщения (main repository)
  it('takes back messages that wait, and sends their files again without an upload', async () => {
    const chat = personalChat(5);
    const said = (id: string) => ({ id, author: 'person', member: 5, text: id, at: '2026-12-10T10:00:00Z' });
    const put = vi.fn(() => Promise.resolve(true));
    const agent = fakeAgent({
      'app.hello': () => ({ ...HELLO, features: ['withdraw'] }),
      'chats.list': () => ({ items: [] }),
      'chat.history': () => ({ items: [said('m1'), said('m2')], next: null, waiting: ['m1', 'm2'] }),
      'chat.withdraw': () => ({ withdrawn: [{ message: 'm1', text: 'm1', replyTo: null, quote: null, files: [{ file: 'u1', name: 'a.txt', mime: null, size: 3, kind: 'document' }], lost: [] }] }),
      'chat.submit': () => ({ ack: 'm3', duplicate: false }),
    });
    const session = createSession({ dial: agent.dial, server: 'https://a.example', putFile: put });
    session.start('wss://a.example/connect/ws');
    await session.open(chat);
    await settle();
    expect(session.agent.value.conversations[chat]!.waiting).toEqual(['m1', 'm2']);
    expect((await session.withdraw(chat, ['m1', 'm2']))?.map(w => w.message)).toEqual(['m1']);
    expect(session.agent.value.conversations[chat]!.messages.map(m => m.id), 'the delivered one stays').toEqual(['m2']);
    expect(session.agent.value.conversations[chat]!.waiting, 'and waits no more').toEqual([]);

    await session.send(chat, 'again', { files: [{ name: 'a.txt', size: 3, type: '', blob: new Blob([]), uploaded: 'u1' }] });
    await settle();
    expect(put).not.toHaveBeenCalled();
    expect(agent.calls.find(c => c.method === 'chat.submit')?.params).toMatchObject({ text: 'again', files: [{ file: 'u1' }] });

    // without the link: what never left the device comes back at once, what may have left stays
    agent.setUp(false);
    agent.breakLink();
    await settle();
    void session.send(chat, 'later');
    expect(session.unqueue(chat)).toEqual([{ text: 'later', replyTo: null, quote: null }]);
    expect(Object.values(session.agent.value.pending).filter(p => p.text === 'later')).toEqual([]);
    session.stop();
  });

  it('says nothing to the agent while the device waits for the owner', async () => {
    const states: string[] = [];
    const agent = fakeAgent({ 'app.hello': () => HELLO }, 'pending');
    const session = createSession({ dial: agent.dial, server: 'https://a.example', onState: (s) => states.push(s) });
    session.start('wss://a.example/connect/ws');
    await session.open(personalChat(5));
    expect(session.send(personalChat(5), 'hi')).toBe(true);
    await settle();
    expect(states).toEqual(['connecting', 'pending']);
    expect(session.agent.value.connection).toBe('pending');
    expect(agent.calls).toEqual([]);
    session.stop();
  });

  it('opens a chat while offline and loads it after the hello', async () => {
    const chat = personalChat(5);
    const agent = fakeAgent({
      'app.hello': () => HELLO,
      'chats.list': () => ({ items: [] }),
      'chat.history': () => ({ items: [{ id: 'm1', author: 'person', member: 5, name: 'Ann', text: 'q', at: null }], next: 4 }),
    });
    const session = createSession({ dial: agent.dial, server: 'https://a.example' });
    await session.open(chat);
    expect(agent.calls).toEqual([]);
    session.start('wss://a.example/connect/ws');
    await settle();
    expect(session.agent.value.conversations[chat]?.older).toBe(4);
    session.stop();
  });

  it('loads the pages after a window that let its newest go, and goes to the end before a message is sent', async () => {
    const chat = 'ws:c1';
    const HELLO_NEWER = { ...HELLO, features: ['newer'] };
    const rows = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ id: `m${from + i}`, row: from + i, author: 'bot', text: 'x', at: '2026-12-10T10:00:00Z' }));
    const agent = fakeAgent({
      'app.hello': () => HELLO_NEWER,
      'chats.list': () => ({ items: [] }),
      'chat.history': (p) => (p.at === 'gone' ? { items: [], next: null, prev: null } : p.at === 'm300' ? { items: rows(201, 100), next: 201, prev: 300 } : typeof p.after === 'number' ? { items: rows(p.after + 1, 100), next: p.after + 1, prev: p.after + 100 }
        : typeof p.before === 'number' ? { items: rows(p.before - 100, 100), next: p.before - 100 } : { items: rows(901, 100), next: 901 }),
      'chat.submit': () => ({ ack: 'a1', duplicate: false }),
    });
    const session = createSession({ dial: agent.dial, server: 'https://a.example' });
    session.start('wss://a.example/connect/ws');
    await settle();
    await session.open(chat);
    await settle();
    for (let i = 0; i < 4; i++) {
      await session.older(chat);
    }
    const c = () => session.agent.value.conversations[chat]!;
    expect([c().messages[0]!.id, c().messages.at(-1)!.id, c().newer]).toEqual(['m501', 'm900', 900]);
    await session.newer(chat);
    expect(agent.calls.at(-1)).toMatchObject({ method: 'chat.history', params: { chat, after: 900 } });
    expect([c().messages[0]!.id, c().messages.at(-1)!.id, c().newer]).toEqual(['m601', 'm1000', 1000]);
    await session.older(chat);
    expect(c().newer).toBe(900);
    expect(await session.around(chat, 'm300')).toBe(true);
    expect(agent.calls.slice(-2).map(x => x.params)).toMatchObject([{ chat, at: 'm300' }, { chat, after: 300 }]);
    expect([c().messages[0]!.id, c().messages.at(-1)!.id, c().newer]).toEqual(['m201', 'm400', 400]);
    expect(await session.around(chat, 'gone')).toBe(false);
    void session.send(chat, 'hello');
    await settle();
    expect([c().newer, c().messages.at(-1)!.id]).toEqual([null, 'm1000']);
    session.stop();
  });

  it('counts unread messages of chats off screen and marks the chat on screen read', async () => {
    const chats = [
      { id: 'ws:c1', kind: 'private', project: null, title: 'One', archived: false, lastMessageAt: null, canWrite: true, messenger: null, unread: 2 },
      { id: 'ws:c2', kind: 'private', project: null, title: 'Two', archived: false, lastMessageAt: null, canWrite: true, messenger: null },
    ];
    const agent = fakeAgent({
      'app.hello': () => ({ ...HELLO, features: ['marks'] }),
      'chats.list': () => ({ items: chats }),
      'chat.history': () => ({ items: [], next: null }),
      'chats.read': () => ({ ok: true }),
      'chats.pin': () => ({ ok: true }),
    });
    const session = createSession({ dial: agent.dial, server: 'https://a.example' });
    session.start('wss://a.example/connect/ws');
    await settle();
    await session.open('ws:c1');
    await settle();
    expect(agent.calls.filter(c => c.method === 'chats.read').map(c => c.params)).toEqual([{ chat: 'ws:c1' }]);
    expect(session.agent.value.chats['ws:c1']!.unread).toBe(0);

    const message = (chat: string, id: string, member: number | null, seq: number) => ({ chat, seq, type: 'message', payload: { id, author: member === null ? 'bot' : 'person', member, name: 'X', text: 't' } });
    agent.notify('chat.event', message('ws:c2', 'm1', null, 1));
    agent.notify('chat.event', message('ws:c2', 'm2', 9, 2));
    agent.notify('chat.event', message('ws:c2', 'm3', 5, 3));
    expect(session.agent.value.chats['ws:c2']!.unread).toBe(2);

    await session.pinChat('ws:c2', true);
    expect(session.agent.value.chats['ws:c2']!.pinned).toBe(true);
    expect(agent.calls.find(c => c.method === 'chats.pin')?.params).toEqual({ chat: 'ws:c2', pinned: true });
    session.stop();
  });

  // spec: brief/client-app.md#отметки-проектов (main repository)
  it('marks a project where something ended while nobody looked, and clears it when it is opened', async () => {
    let looks = true;
    const item = (id: string, project: number) => ({ id, kind: 'private', project, title: id, mentionOnly: false, archived: false, lastMessageAt: null, canWrite: true });
    const project = (id: number) => ({ id, name: 'P' + String(id), goal: '', status: 'active', access: 'own' });
    let projects = [project(2), project(3)];
    const agent = fakeAgent({
      'app.hello': () => ({ ...HELLO, features: ['project', 'projects.edit'] }),
      'chats.list': () => ({ items: [item('ws:c2', 2), item('ws:c3', 3)] }),
      'projects.list': () => ({ items: projects }),
      'projects.create': () => {
        projects = [...projects, project(4)];
        return { ok: true, text: '', project: project(4) };
      },
      'projects.delete': p => (p.name === 'P3' ? { ok: false, text: 'works now' } : { ok: true, text: 'gone' }),
      'chat.history': () => ({ items: [], next: null }),
    });
    const s = createSession({ server: 'https://a.example', dial: agent.dial, looks: () => looks });
    s.start('wss://a.example/api/app');
    await settle();
    await s.refreshProjects();
    s.showProject(2);
    const news = () => Object.keys(s.agent.value.news);
    let seq = 0;
    const turn = (chat: string) => {
      seq += 2;
      agent.notify('chat.event', { chat, seq: seq - 1, type: 'status', payload: { status: 'working' } });
      agent.notify('chat.event', { chat, seq, type: 'status', payload: { status: 'idle' } });
    };
    turn('ws:c2');
    expect(news(), 'the project on screen').toEqual([]);
    turn('ws:c3');
    expect(news()).toEqual(['3']);
    agent.notify('jobs.changed', { job: 1, project: 2, ended: false });
    agent.notify('jobs.changed', { job: 1, project: 2, ended: true });
    expect(news()).toEqual(['3']);
    looks = false;
    agent.notify('jobs.changed', { job: 1, project: 2, ended: true });
    expect(news(), 'the window is not looked at').toEqual(['2', '3']);
    looks = true;
    s.seen();
    expect(news()).toEqual(['3']);
    s.showProject(3);
    expect(news()).toEqual([]);

    expect(await s.createProject('P4')).toMatchObject({ ok: true, project: { id: 4 } });
    expect(Object.keys(s.agent.value.projects)).toEqual(['2', '3', '4']);
    expect(await s.deleteProject(3, 'P3')).toEqual({ ok: false, text: 'works now' });
    projects = [project(2)];
    agent.notify('projects.changed', {});
    await settle();
    expect(Object.keys(s.agent.value.projects), 'deleted on another device').toEqual(['2']);
    s.stop();
  });

  it('reads every chat in sight, and not one behind another tab', async () => {
    // spec: brief/client-app.md#уведомления-и-отметки (main repository)
    const item = (id: string) => ({ id, kind: 'private', project: null, title: id, archived: false, lastMessageAt: null, canWrite: true, messenger: null, unread: 0 });
    const agent = fakeAgent({
      'app.hello': () => ({ ...HELLO, features: ['marks'] }),
      'chats.list': () => ({ items: [item('ws:c1'), item('ws:c2')] }),
      'chat.history': () => ({ items: [], next: null }),
      'chats.read': () => ({ ok: true }),
    });
    const session = createSession({ dial: agent.dial, server: 'https://a.example' });
    session.start('wss://a.example/connect/ws');
    await settle();
    await session.open('ws:c1');
    await session.open('ws:c2');
    session.look('ws:c1', false);
    const say = (chat: string, seq: number) => agent.notify('chat.event', { chat, seq, type: 'message', payload: { id: 'm' + seq, author: 'bot', member: null, name: 'X', text: 't' } });
    const unread = () => ['ws:c1', 'ws:c2'].map(c => session.agent.value.chats[c]!.unread);
    say('ws:c1', 1);
    say('ws:c2', 2);
    expect(unread()).toEqual([1, 0]);
    session.look('ws:c1', true);
    expect(unread(), 'the tab came to the front').toEqual([0, 0]);
    say('ws:c1', 3);
    say('ws:c2', 4);
    expect(unread(), 'side by side').toEqual([0, 0]);
    // an answer that was written before the eyes comes as the end of its stream, not as a message
    session.look('ws:c1', false);
    const stop = (chat: string, seq: number, message: string | null) => agent.notify('chat.event', { chat, seq, type: 'stream.stop', payload: { stream: 's' + seq, text: 'done', message } });
    stop('ws:c1', 5, null);
    expect(unread(), 'its messages follow').toEqual([0, 0]);
    stop('ws:c1', 6, 'm6');
    expect(unread()).toEqual([1, 0]);
    const reads = () => agent.calls.filter(c => c.method === 'chats.read').length;
    const before = reads();
    session.look('ws:c1', true);
    await settle();
    expect(unread()).toEqual([0, 0]);
    expect(reads(), 'the server knows').toBeGreaterThan(before);
    session.stop();
  });

  it('leaves a message to the chat on screen unread while the person looks away, and marks it when they look again', async () => {
    // spec: brief/client-app.md#уведомления-и-отметки (main repository)
    const agent = fakeAgent({
      'app.hello': () => ({ ...HELLO, features: ['marks'] }),
      'chats.list': () => ({ items: [{ id: 'ws:c1', kind: 'private', project: null, title: 'One', archived: false, lastMessageAt: null, canWrite: true, messenger: null, unread: 0 }] }),
      'chat.history': () => ({ items: [], next: null }),
      'chats.read': () => ({ ok: true }),
    });
    let looks = false;
    const session = createSession({ dial: agent.dial, server: 'https://a.example', looks: () => looks });
    session.start('wss://a.example/connect/ws');
    await settle();
    await session.open('ws:c1');
    await settle();
    agent.notify('chat.event', { chat: 'ws:c1', seq: 1, type: 'message', payload: { id: 'm1', author: 'bot', member: null, name: 'X', text: 't' } });
    const reads = () => agent.calls.filter(c => c.method === 'chats.read').length;
    expect([session.agent.value.chats['ws:c1']!.unread, reads()]).toEqual([1, 0]);
    looks = true;
    session.seen();
    await settle();
    expect([session.agent.value.chats['ws:c1']!.unread, reads()]).toEqual([0, 1]);
    session.seen();
    await settle();
    expect(reads(), 'nothing unread: no call').toBe(1);
    session.stop();
  });

  it('does not call what the server does not offer', async () => {
    const agent = fakeAgent({ 'app.hello': () => HELLO, 'chats.list': () => ({ items: [] }), 'chat.history': () => ({ items: [], next: null }) });
    const session = createSession({ dial: agent.dial, server: 'https://a.example' });
    session.start('wss://a.example/connect/ws');
    await session.open('ws:c1');
    await settle();
    expect(await session.pinChat('ws:c1', true)).toBe(false);
    expect(await session.members('ws:c1')).toBeNull();
    expect(await session.chatInfo('ws:c1')).toBeNull();
    expect(await session.chatModels('ws:c1')).toBeNull();
    expect(await session.setChatModel('ws:c1', 'a:m')).toBe(false);
    expect(agent.calls.map(c => c.method)).not.toEqual(expect.arrayContaining(['chats.read']));
    session.stop();
  });

  it('uploads the files of a message by their tickets and sends their ids', async () => {
    const chat = personalChat(5);
    const agent = fakeAgent({
      'app.hello': () => HELLO,
      'chats.list': () => ({ items: [] }),
      'chat.history': () => ({ items: [], next: null }),
      'files.upload': (p) => ({ file: 'u-' + String(p.name), url: '/api/app/files/' + 'a'.repeat(32) }),
      'chat.submit': () => ({ ack: 'm1', duplicate: false }),
    });
    const put: string[] = [];
    const session = createSession({ dial: agent.dial, server: 'https://a.example', putFile: (path, f) => { put.push(path + ' ' + f.name); return Promise.resolve(true); } });
    session.start('wss://a.example/connect/ws');
    await session.open(chat);
    await settle();
    const file = { name: 'a.png', size: 3, type: 'image/png', blob: new Blob(['abc']) };
    expect(await session.send(chat, '', { files: [file], replyTo: 'm0' })).toBe(true);
    await settle();
    expect(agent.calls.find(c => c.method === 'files.upload')?.params).toEqual({ chat, name: 'a.png', size: 3, mime: 'image/png' });
    expect(put).toEqual(['/api/app/files/' + 'a'.repeat(32) + ' a.png']);
    expect(agent.calls.find(c => c.method === 'chat.submit')?.params).toMatchObject({ chat, text: '', files: [{ file: 'u-a.png' }], replyTo: 'm0' });
    session.stop();
  });

  // spec: brief/client-app.md#фото-и-видео-с-камеры (main repository) — a video taken by the camera tells its length
  it('uploads a video of the camera with its length, and a voice as a voice', async () => {
    const chat = personalChat(5);
    const agent = fakeAgent({
      'app.hello': () => HELLO,
      'chats.list': () => ({ items: [] }),
      'chat.history': () => ({ items: [], next: null }),
      'files.upload': (p) => ({ file: 'u-' + String(p.name), url: '/api/app/files/' + 'a'.repeat(32) }),
      'chat.submit': () => ({ ack: 'm1', duplicate: false }),
    });
    const session = createSession({ dial: agent.dial, server: 'https://a.example', putFile: () => Promise.resolve(true) });
    session.start('wss://a.example/connect/ws');
    await session.open(chat);
    await settle();
    const video = { name: 'video.webm', size: 3, type: 'video/webm', blob: new Blob(['vp8']), duration: 12.4 };
    const voice = { name: 'voice.webm', size: 3, type: 'audio/webm', blob: new Blob(['opu']), voice: { duration: 4 } };
    expect(await session.send(chat, 'смотри', { files: [video, voice] })).toBe(true);
    await settle();
    const uploads = agent.calls.filter(c => c.method === 'files.upload').map(c => c.params);
    expect(uploads).toContainEqual({ chat, name: 'video.webm', size: 3, mime: 'video/webm', duration: 12 });
    expect(uploads).toContainEqual({ chat, name: 'voice.webm', size: 3, mime: 'audio/webm', voice: true, duration: 4 });
    session.stop();
  });

  it('uploads the big files of a message first, tells how much went, and can be stopped', async () => {
    const chat = 'ws:c1';
    const agent = fakeAgent({
      'app.hello': () => ({ ...HELLO, limits: { ...HELLO.limits, upload: 2_000_000_000 }, features: ['stream'] }),
      'chats.list': () => ({ items: [] }),
      'chat.history': () => ({ items: [], next: null }),
      'files.upload': (p) => ({ file: 'u-' + String(p.name), url: '/api/app/files/' + 'a'.repeat(32) }),
      'files.get': (p) => ({ url: '/api/app/files/' + (p.stream === true ? 's' : 'o').repeat(32) }),
      'chat.submit': () => ({ ack: 'm1', duplicate: false }),
    });
    const order: string[] = [];
    let hang: ((v: boolean) => void) | null = null;
    const session = createSession({
      dial: agent.dial, server: 'https://a.example',
      putFile: (_path, f, sent, signal) => {
        order.push(f.name);
        sent?.(f.size / 2);
        if (f.name !== 'slow') {
          return Promise.resolve(true);
        }
        return new Promise((r) => { hang = r; signal?.addEventListener('abort', () => r(false)); });
      },
    });
    session.start('wss://a.example/connect/ws');
    await session.open(chat);
    await settle();
    expect(session.maxUpload.value).toBe(2_000_000_000);
    expect(await session.streamUrl(chat, 'm1')).toBe('/api/app/files/' + 's'.repeat(32));
    const f = (name: string, size: number) => ({ name, size, type: '', blob: new Blob(['x']) });
    expect(await session.send(chat, '', { files: [f('small', 10), f('film', 1_000_000_000)] })).toBe(true);
    await settle();
    expect(order).toEqual(['film', 'small']);
    expect(agent.calls.find(c => c.method === 'chat.submit')?.params).toMatchObject({ files: [{ file: 'u-small' }, { file: 'u-film' }] });

    const going = session.send(chat, '', { files: [f('slow', 1000)] });
    await settle();
    expect(hang).not.toBeNull();
    expect(session.uploading.value[chat]).toEqual({ name: 'slow', sent: 500, total: 1000 });
    session.cancelUpload(chat);
    expect(await going).toBe(false);
    expect(session.uploading.value).toEqual({});
    expect(session.error.value, 'a person stopped it: nothing to tell').toBe('');
    session.stop();
  });

  it('sends a read mark held back by the pace later, and on leaving the chat', async () => {
    let time = 0;
    // only the timers of the marks (1500 ms here) are run by hand; the rest of the client's timers never fire
    const marks: (() => void)[] = [];
    const clock = { later: (ms: number, fn: () => void) => { if (ms === 1500) marks.push(fn); return () => { const i = marks.indexOf(fn); if (i !== -1) marks.splice(i, 1); }; } };
    let lists = 0;
    const agent = fakeAgent({
      'app.hello': () => ({ ...HELLO, features: ['marks'] }),
      'chats.list': () => { lists++; return { items: [] }; },
      'chat.history': () => ({ items: [], next: null }),
      'chats.read': () => ({ ok: true }),
    });
    const session = createSession({ dial: agent.dial, server: 'https://a.example', clock, now: () => time });
    session.start('wss://a.example/connect/ws');
    await session.open('ws:c1');
    await settle();
    const reads = () => agent.calls.filter(c => c.method === 'chats.read').length;
    expect(reads()).toBe(1);

    time = 500;
    agent.notify('chat.event', { chat: 'ws:c1', seq: 1, type: 'message', payload: { id: 'm1', author: 'bot', text: 'a' } });
    await settle();
    expect(reads()).toBe(1);
    // the held mark goes when the pace allows
    time = 2500;
    expect(marks).toHaveLength(1);
    marks.shift()?.();
    await settle();
    expect(reads()).toBe(2);

    time = 3000;
    agent.notify('chat.event', { chat: 'ws:c1', seq: 2, type: 'message', payload: { id: 'm2', author: 'bot', text: 'b' } });
    session.close('ws:c1');
    await settle();
    expect(reads()).toBe(3);

    // many changes while the list is read: one more read after, not one per change
    const before = lists;
    void session.refreshChats();
    void session.refreshChats();
    void session.refreshChats();
    await settle();
    expect(lists - before).toBe(2);
    session.stop();
  });

  it('asks the projects by a method when the server offers it', async () => {
    const agent = fakeAgent({
      'app.hello': () => ({ ...HELLO, features: ['project'] }),
      'chats.list': () => ({ items: [] }),
      'projects.list': () => ({ items: [{ id: 2, name: 'Site', goal: '', status: 'active', access: 'own' }] }),
    });
    const session = createSession({ dial: agent.dial, server: 'https://a.example' });
    session.start('wss://a.example/connect/ws');
    await settle();
    await session.refreshProjects();
    expect(session.error.value).toBe('');
    expect(Object.values(session.agent.value.projects).map(p => p.name)).toEqual(['Site']);
    expect(agent.calls.map(c => c.method)).not.toContain('chat.send');
    session.stop();
  });
});

describe('work without the network', () => {
  const chat = personalChat(5);
  const kept = (): [string, unknown][] => [
    ['agent', { member: { id: 5, name: 'Ann' }, rights: { agentOwner: true }, limits: HELLO.limits, messengers: ['telegram'], features: [], manage: [] }],
    ['chats', [{ id: chat, kind: 'personal', project: null, title: 'Me', mentionOnly: false, archived: false, lastMessageAt: null, canWrite: true, messenger: null, pinned: false, unread: 0 }]],
    ['chat:' + chat, [{ id: 'm1', author: 'bot', member: null, name: 'Mercurius', text: 'Kept', replyTo: null, buttons: [], files: [], at: '2026-12-10T10:00:00Z', editedAt: null }]],
    ['chat:gone', [{ id: 'g1', author: 'bot', member: null, name: '', text: 'Old', replyTo: null, buttons: [], files: [], at: null, editedAt: null }]],
    ['queue', [
      { chat, text: 'written offline', clientId: 'q-1', at: Date.now() - 60_000 },
      { chat, text: 'written last week', clientId: 'q-old', at: Date.now() - 7 * 24 * 3600_000 },
      { chat, text: 'refused before', clientId: 'q-no', at: Date.now(), error: 'archived' },
      { chat: 7, text: 'broken' },
    ]],
  ];

  it('shows what the device kept before the link, then sends the queue with its own clientId', async () => {
    const store = memoryOfflineStore(kept());
    const agent = fakeAgent({
      'app.hello': () => HELLO,
      'chats.list': () => ({ items: [] }),
      'chat.history': () => ({ items: [{ id: 'm2', author: 'bot', text: 'Fresh', at: '2026-12-11T10:00:00Z' }], next: null }),
      'chat.submit': () => ({ ack: 'm3', duplicate: false }),
    });
    const session = createSession({ dial: agent.dial, server: 'https://a.example', offline: store, clock: instant });
    session.start('wss://a.example/connect/ws');
    await Promise.resolve();
    await Promise.resolve();
    // before the link: the member, the chat and its last messages, and the send that waits
    expect(session.agent.value.member?.id).toBe(5);
    expect(session.agent.value.conversations[chat]!.messages.map(m => m.text)).toEqual(['Kept']);
    expect(pendingOf(session.agent.value, chat).map(p => [p.clientId, p.status])).toEqual([['q-1', 'sending'], ['q-old', 'failed'], ['q-no', 'failed']]);
    expect(agent.calls).toEqual([]);
    await session.open(chat);
    await settle();
    expect(agent.calls.filter(c => c.method === 'chat.submit').map(c => c.params?.clientId)).toEqual(['q-1']);
    // the newest page replaced what was kept
    expect(session.agent.value.conversations[chat]!.messages.map(m => m.text)).toEqual(['Fresh']);
    await settle();
    // what is new is kept; a chat that left the list is gone from the device
    expect((store.data.get('chat:' + chat) as { text: string }[]).map(m => m.text)).toEqual(['Fresh']);
    expect(store.data.has('chat:gone')).toBe(false);
    // the sent one left the queue at once; the old and the refused wait for the person, with their first time
    const queue = store.data.get('queue') as { clientId: string; at: number; error?: string }[];
    expect(queue.map(q => [q.clientId, q.error ?? null])).toEqual([['q-old', 'waited too long without the connection: send it again or drop it'], ['q-no', 'archived']]);
    expect(queue[0]!.at).toBeLessThan(Date.now() - 24 * 3600_000);
    session.stop();
  });

  it('keeps no send with a secret and writes nothing after stop', async () => {
    const store = memoryOfflineStore();
    const agent = fakeAgent({ 'app.hello': () => HELLO, 'chats.list': () => ({ items: [] }), 'chat.history': () => ({ items: [], next: null }) });
    agent.setUp(false);
    const session = createSession({ dial: agent.dial, server: 'https://a.example', offline: store, clock: instant });
    session.start('wss://a.example/connect/ws');
    await settle();
    void session.send(chat, '/secret db hunter2');
    void session.send(chat, 'plain words');
    await settle();
    expect((store.data.get('queue') as { text: string }[]).map(q => q.text)).toEqual(['plain words']);
    session.stop();
    await store.clear();
    void session.send(chat, 'after');
    await settle();
    expect(store.data.size).toBe(0);
  });
});
