// @vitest-environment node
import { createHash, createPrivateKey, createPublicKey, sign as nodeSign, verify as nodeVerify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Clock, LinkEvents } from '../../src/protocol/connection.js';
import {
  clientData, derToRaw, deviceDial, fingerprintOf, generateKey, HANDSHAKE_TIMEOUT, MAX_TEXT, publicPem, rawToDer, serverData,
  SUBPROTOCOL, verify, webCryptoIdentity, type DeviceIdentity, type Ready,
} from '../../src/protocol/handshake.js';
import { audience, parseInvite } from '../../src/protocol/invite.js';
import type { OpenSocket, SocketHandlers } from '../../src/protocol/socket.js';

const v = JSON.parse(readFileSync(join(import.meta.dirname, '../testdata/handshake.json'), 'utf8')) as Record<string, string> & { audiences: Record<string, string> };

describe('the device protocol on WebCrypto, against the vectors of mercurius-connect', () => {
  it('spells the audience and the phrases the same way', () => {
    for (const [raw, want] of Object.entries(v.audiences)) {
      expect(audience(raw), raw).toBe(want);
    }
    expect(serverData(v.audience!, v.client_nonce!, v.server_nonce!, v.client_fingerprint!)).toBe(v.server_data);
    expect(clientData(v.audience!, v.server_nonce!, v.client_nonce!, v.server_fingerprint!)).toBe(v.client_data);
  });

  it('computes the same fingerprints', async () => {
    expect(await fingerprintOf(v.client_public!)).toBe(v.client_fingerprint);
    expect(await fingerprintOf(v.server_public!)).toBe(v.server_fingerprint);
  });

  it('verifies the DER signatures of both sides and refuses a changed phrase', async () => {
    expect(await verify(v.server_public!, v.server_data!, v.server_signature!)).toBe(true);
    expect(await verify(v.client_public!, v.client_data!, v.client_signature!)).toBe(true);
    expect(await verify(v.server_public!, v.server_data! + 'x', v.server_signature!)).toBe(false);
    expect(await verify(v.server_public!, v.server_data!, 'AAAA')).toBe(false);
  });

  it('turns r‖s into DER and back, keeping the leading zero bytes right', () => {
    const raw = new Uint8Array(64);
    raw[0] = 0x80;
    raw[33] = 0x01;
    const der = rawToDer(raw);
    expect(der[3]).toBe(33);
    expect(derToRaw(der)).toEqual(raw);
    expect(derToRaw(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it('makes a key that cannot be exported, whose signatures node:crypto verifies as DER', async () => {
    const pair = await generateKey();
    const pem = await publicPem(pair.publicKey);
    const id = webCryptoIdentity(pair.privateKey, pem, v.server_fingerprint!);
    expect(await fingerprintOf(pem)).toMatch(/^SHA256:[0-9a-f]{64}$/);
    const signature = await id.sign('phrase');
    expect(nodeVerify('sha256', Buffer.from('phrase'), createPublicKey(pem), Buffer.from(signature, 'base64'))).toBe(true);
    await expect(crypto.subtle.exportKey('pkcs8', pair.privateKey)).rejects.toThrow();
  });
});

describe('parseInvite', () => {
  const make = (o: unknown) => 'mdc1.' + Buffer.from(JSON.stringify(o)).toString('base64url');
  const key = 'SHA256:' + 'ab'.repeat(32);
  const code = 'A'.repeat(32);
  it('reads the line of the server command', () => {
    expect(parseInvite(make({ server: 'https://a', key, code }))).toEqual({ server: 'https://a', serverKey: key, code });
    expect(parseInvite(`  ${make({ server: 'https://ä.example', key, code })}\n`)?.server).toBe('https://ä.example');
  });
  it('refuses anything else', () => {
    expect(parseInvite(make({ server: 'https://a', key: 'x', code }))).toBeNull();
    expect(parseInvite(make({ server: 'https://a', key, code: 'a'.repeat(32) }))).toBeNull();
    expect(parseInvite(make({ server: 'javascript:alert(1)', key, code }))).toBeNull();
    expect(parseInvite(make([1, 2]))).toBeNull();
    expect(parseInvite('mdc1.%%%')).toBeNull();
    expect(parseInvite('mdc1.' + 'A'.repeat(3000))).toBeNull();
    expect(parseInvite('mk_' + 'a'.repeat(48))).toBeNull();
  });
});

// A server of the device protocol in memory: it answers the way /connect/ws does, signing with the test key.
type Script = { deny?: string; challenge?: (m: Record<string, unknown>, aud: string) => Record<string, unknown> | string; protocol?: string };

function fakeServer(script: Script = {}) {
  const sent: Record<string, unknown>[] = [];
  const raw: string[] = [];
  let handlers: SocketHandlers | null = null;
  let closed = 0;
  let hello: Record<string, unknown> | null = null;
  const sn = Buffer.alloc(32, 9).toString('base64');
  const fp = (pem: string) => 'SHA256:' + createHash('sha256').update(createPublicKey(pem).export({ type: 'spki', format: 'der' })).digest('hex');
  const push = (m: unknown) => setTimeout(() => handlers?.text(typeof m === 'string' ? m : JSON.stringify(m)), 0);
  const open: OpenSocket = (url, subprotocol, h) => {
    handlers = h;
    const aud = audience(url);
    expect(subprotocol).toBe(SUBPROTOCOL);
    setTimeout(() => h.open(script.protocol ?? SUBPROTOCOL), 0);
    return {
      send: (text) => {
        raw.push(text);
        const m = JSON.parse(text) as Record<string, unknown>;
        sent.push(m);
        if (hello === null) {
          hello = m;
          if (script.deny !== undefined) {
            push({ type: 'denied', code: script.deny, message: 'no' });
            return;
          }
          const signature = nodeSign('sha256', Buffer.from(serverData(aud, String(m.nonce), sn, fp(String(m.key)))), createPrivateKey(v.server_private_test_only!)).toString('base64');
          const challenge = { type: 'challenge', protocol: 1, key: v.server_public, nonce: sn, signature, policy: { ping: 25, pong: 10, frame: 32768, window: 262144, streams: 16 } };
          push(script.challenge ? script.challenge(challenge, aud) : challenge);
          return;
        }
        if (m.type === 'auth') {
          const ok = nodeVerify('sha256', Buffer.from(clientData(aud, sn, String(hello.nonce), v.server_fingerprint!)), createPublicKey(String(hello.key)), Buffer.from(String(m.signature), 'base64'));
          push(ok ? { type: 'ready', device: '7', name: 'browser', status: 'pending' } : { type: 'denied', code: 'auth', message: 'bad' });
        }
      },
      close: () => { closed++; },
    };
  };
  return { open, sent, raw, push, get closed() { return closed; }, get handlers() { return handlers; } };
}

async function identity(serverKey = v.server_fingerprint!): Promise<DeviceIdentity> {
  const pair = await generateKey();
  return webCryptoIdentity(pair.privateKey, await publicPem(pair.publicKey), serverKey);
}

function recorder() {
  const seen = { open: 0, messages: [] as string[], closed: [] as (number | undefined)[] };
  const events: LinkEvents = { open: () => { seen.open++; }, message: (t) => { seen.messages.push(t); }, closed: (r) => { seen.closed.push(r); } };
  return { seen, events };
}

const until = async (check: () => boolean) => {
  for (let i = 0; i < 200 && !check(); i++) {
    await new Promise(r => setTimeout(r, 5));
  }
};

const info = { os: 'web', arch: '', host: 'browser', user: '' };

describe('deviceDial', () => {
  it('signs in, tells the status and policy, then carries the texts of JSON-RPC both ways', async () => {
    const server = fakeServer();
    const r = recorder();
    const ready: Ready[] = [];
    const link = deviceDial({ identity: await identity(), openSocket: server.open, client: 'mercurius-web/0.2.0', info, enroll: () => 'B'.repeat(32), onReady: (x) => ready.push(x) })('wss://agent.example/connect/ws', '', r.events);
    await until(() => r.seen.open > 0);
    expect(server.sent[0]).toMatchObject({ type: 'hello', role: 'chat', enroll: 'B'.repeat(32), client: 'mercurius-web/0.2.0', protocol: { min: 1, max: 1 }, info });
    expect(ready).toEqual([{ status: 'pending', device: '7', policy: { ping: 25, pong: 10, frame: 32768, window: 262144, streams: 16 } }]);
    server.push('{"jsonrpc":"2.0","method":"chat.event","params":{}}');
    await until(() => r.seen.messages.length > 0);
    expect(r.seen.messages).toEqual(['{"jsonrpc":"2.0","method":"chat.event","params":{}}']);
    expect(link.send('{"jsonrpc":"2.0","id":1,"method":"app.hello"}')).toBe(true);
    expect(server.raw.at(-1)).toBe('{"jsonrpc":"2.0","id":1,"method":"app.hello"}');
    // the server counts bytes: three bytes a letter in Chinese
    expect(link.send('"' + '字'.repeat(MAX_TEXT / 3) + '"')).toBe(false);
    link.close();
    expect(server.closed).toBe(1);
  });

  it('takes a JSON-RPC text that comes in the same read as ready', async () => {
    const server = fakeServer();
    const r = recorder();
    const open: OpenSocket = (url, sub, h) => server.open(url, sub, {
      ...h,
      text: (data) => {
        h.text(data);
        if (data.includes('"ready"')) {
          // Node delivers both messages of one network read before any promise runs
          h.text('{"jsonrpc":"2.0","method":"chats.changed","params":{}}');
        }
      },
    });
    deviceDial({ identity: await identity(), openSocket: open, client: 'c', info })('wss://agent.example/connect/ws', '', r.events);
    await until(() => r.seen.messages.length > 0);
    expect(r.seen.open).toBe(1);
    expect(r.seen.closed).toEqual([]);
    expect(r.seen.messages).toEqual(['{"jsonrpc":"2.0","method":"chats.changed","params":{}}']);
  });

  it('tells a pending device apart: the link opens as pending', async () => {
    const server = fakeServer();
    const statuses: (string | undefined)[] = [];
    const events: LinkEvents = { open: (status) => { statuses.push(status); }, message: () => undefined, closed: () => undefined };
    deviceDial({ identity: await identity(), openSocket: server.open, client: 'c', info })('wss://agent.example/connect/ws', '', events);
    await until(() => statuses.length > 0);
    expect(statuses).toEqual(['pending']);
  });

  it('refuses a server whose key is not the pinned one, without signing anything', async () => {
    const server = fakeServer();
    const r = recorder();
    deviceDial({ identity: await identity('SHA256:' + '0'.repeat(64)), openSocket: server.open, client: 'c', info })('wss://agent.example/connect/ws', '', r.events);
    await until(() => r.seen.closed.length > 0);
    expect(r.seen.closed).toEqual([403]);
    expect(server.sent.map(m => m.type)).toEqual(['hello']);
  });

  it('refuses a challenge with a wrong signature, nonce or policy', async () => {
    for (const change of [
      (m: Record<string, unknown>) => ({ ...m, signature: Buffer.alloc(70).toString('base64') }),
      (m: Record<string, unknown>) => ({ ...m, nonce: 'AAAA' }),
      (m: Record<string, unknown>) => ({ ...m, policy: { ping: 1, pong: 1, frame: 1, window: 1, streams: 1 } }),
      (m: Record<string, unknown>) => ({ ...m, protocol: 2 }),
    ]) {
      const server = fakeServer({ challenge: change });
      const r = recorder();
      deviceDial({ identity: await identity(), openSocket: server.open, client: 'c', info })('wss://agent.example/connect/ws', '', r.events);
      await until(() => r.seen.closed.length > 0);
      expect(r.seen.closed).toEqual([403]);
      expect(server.sent.map(m => m.type)).toEqual(['hello']);
    }
  });

  it('maps denials: revoked is 401, refusals for good 403, the rest are tried again', async () => {
    for (const [code, want] of [['revoked', 401], ['auth', 403], ['enroll', 403], ['pending_limit', 403], ['busy', undefined]] as const) {
      const server = fakeServer({ deny: code });
      const r = recorder();
      deviceDial({ identity: await identity(), openSocket: server.open, client: 'c', info })('wss://agent.example/connect/ws', '', r.events);
      await until(() => r.seen.closed.length > 0);
      expect(r.seen.closed, code).toEqual([want]);
    }
  });

  it('closes on a wrong subprotocol, an oversize or broken handshake message and a binary message', async () => {
    const wrong = fakeServer({ protocol: '' });
    const r1 = recorder();
    deviceDial({ identity: await identity(), openSocket: wrong.open, client: 'c', info })('wss://a/connect/ws', '', r1.events);
    await until(() => r1.seen.closed.length > 0);
    expect(r1.seen.closed).toEqual([undefined]);
    expect(wrong.sent).toEqual([]);

    for (const bad of [{ type: 'challenge', pad: 'x'.repeat(17 * 1024) }, 'not json', '[1]']) {
      const server = fakeServer({ challenge: () => (typeof bad === 'string' ? bad : JSON.stringify(bad)) });
      const r = recorder();
      deviceDial({ identity: await identity(), openSocket: server.open, client: 'c', info })('wss://a/connect/ws', '', r.events);
      await until(() => r.seen.closed.length > 0);
      expect(r.seen.closed).toEqual([undefined]);
    }

    const server = fakeServer();
    const r = recorder();
    deviceDial({ identity: await identity(), openSocket: server.open, client: 'c', info })('wss://a/connect/ws', '', r.events);
    await until(() => r.seen.open > 0);
    server.handlers!.binary();
    expect(r.seen.closed).toEqual([undefined]);
  });

  it('gives up a handshake that takes longer than 30 s', async () => {
    const timers: { ms: number; fn: () => void }[] = [];
    const clock: Clock = { later: (ms, fn) => { timers.push({ ms, fn }); return () => undefined; } };
    const r = recorder();
    const silent: OpenSocket = () => ({ send: () => undefined, close: () => undefined });
    deviceDial({ identity: await identity(), openSocket: silent, client: 'c', info, clock })('wss://a/connect/ws', '', r.events);
    expect(timers.map(t => t.ms)).toEqual([HANDSHAKE_TIMEOUT]);
    timers[0]!.fn();
    expect(r.seen.closed).toEqual([undefined]);
  });
});
