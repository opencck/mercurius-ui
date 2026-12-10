// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Clock } from '../../src/protocol/connection.js';
import { RPC_CLOSED, RPC_METHOD_NOT_FOUND, RPC_TIMEOUT, RpcClient, RpcError } from '../../src/protocol/rpc.js';

function harness(sendOk = true) {
  const sent: Record<string, unknown>[] = [];
  const notes: [string, unknown][] = [];
  const timers: { ms: number; fn: () => void; live: boolean }[] = [];
  const clock: Clock = { later: (ms, fn) => { const t = { ms, fn, live: true }; timers.push(t); return () => { t.live = false; }; } };
  const rpc = new RpcClient({ send: (t) => { sent.push(JSON.parse(t) as Record<string, unknown>); return sendOk; }, notify: (m, p) => notes.push([m, p]), clock });
  return { rpc, sent, notes, timers };
}

describe('RpcClient', () => {
  it('numbers calls and settles each with its own answer', async () => {
    const h = harness();
    const a = h.rpc.call('app.hello');
    const b = h.rpc.call('chats.list', { archived: false });
    expect(h.sent).toEqual([{ jsonrpc: '2.0', id: 1, method: 'app.hello' }, { jsonrpc: '2.0', id: 2, method: 'chats.list', params: { archived: false } }]);
    h.rpc.receive('{"jsonrpc":"2.0","id":2,"result":{"items":[]}}');
    h.rpc.receive('{"jsonrpc":"2.0","id":1,"error":{"code":-32004,"message":"not_found"}}');
    await expect(b).resolves.toEqual({ items: [] });
    await expect(a).rejects.toMatchObject({ code: -32004, message: 'not_found' });
    expect(h.timers.every(t => !t.live)).toBe(true);
    expect(h.rpc.waiting).toBe(0);
  });

  it('rejects a call with no answer in 30 s, and ignores the answer that comes later', async () => {
    const h = harness();
    const a = h.rpc.call('chat.history', { chat: 'ws:c1' });
    expect(h.timers[0]!.ms).toBe(30_000);
    h.timers[0]!.fn();
    const e = await a.catch((x: unknown) => x);
    expect(e).toBeInstanceOf(RpcError);
    expect((e as RpcError).code).toBe(RPC_TIMEOUT);
    expect((e as RpcError).unanswered).toBe(true);
    h.rpc.receive('{"jsonrpc":"2.0","id":1,"result":{}}');
    expect(h.rpc.waiting).toBe(0);
  });

  it('rejects every pending call when the link is gone, and a call that could not leave at once', async () => {
    const h = harness();
    const calls = [h.rpc.call('a'), h.rpc.call('b')];
    h.rpc.close();
    for (const c of calls) {
      await expect(c).rejects.toMatchObject({ code: RPC_CLOSED });
    }
    await expect(harness(false).rpc.call('a')).rejects.toMatchObject({ code: RPC_CLOSED });
  });

  it('hands notifications over and answers requests of the server with method not found', () => {
    const h = harness();
    h.rpc.receive('{"jsonrpc":"2.0","method":"chat.event","params":{"chat":"ws:c1"}}');
    h.rpc.receive('{"jsonrpc":"2.0","id":"srq-1","method":"approval","params":{}}');
    expect(h.notes).toEqual([['chat.event', { chat: 'ws:c1' }]]);
    expect(h.sent).toEqual([{ jsonrpc: '2.0', id: 'srq-1', error: { code: RPC_METHOD_NOT_FOUND, message: 'method not found' } }]);
  });

  it('drops what is not JSON-RPC 2.0 and answers it did not ask for', async () => {
    const h = harness();
    const a = h.rpc.call('a');
    for (const bad of ['nope', '[]', '{"id":1,"result":1}', '{"jsonrpc":"2.0","id":7,"result":1}', '{"jsonrpc":"2.0","id":"1","result":1}']) {
      h.rpc.receive(bad);
    }
    expect(h.rpc.waiting).toBe(1);
    h.rpc.receive('{"jsonrpc":"2.0","id":1,"error":{"code":"x","message":' + JSON.stringify('m'.repeat(5000)) + '}}');
    const e = await a.catch((x: unknown) => x) as RpcError;
    expect(e.code).toBe(-32603);
    expect(e.message.length).toBe(1000);
  });
});
