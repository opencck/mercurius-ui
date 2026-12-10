// The device protocol mercurius-device.1 on WebCrypto: the key of the device, the signed phrases, and the dial that
// signs in and then carries the texts of JSON-RPC. The browser and the Electron main process share it; the identity
// signs, so the desktop may sign with node:crypto and the browser with a non-extractable WebCrypto key.
// spec: brief/client-app.md#вход-в-клиентское-приложение (main repository)
// spec: brief/connections.md#рукопожатие-и-опознание-устройства (main repository)
// ref: services/web/src/device.ts@b98385e, services/web/src/link.ts@b98385e (browserDial) — moved here; the rules of
//      clients/desktop/electron/device-dial.ts@145757f (FOR_GOOD, 401/403, 30 s, 16 KiB handshake message, pinned
//      key checked before signing) joined in; the vectors are shared (test/testdata/handshake.json, from mercurius-connect)
import type { Clock, Dial, LinkEvents } from './connection.js';
import { systemClock } from './connection.js';
import { isObj, parseObject, utf8Length, type Obj } from './guard.js';
import { audience } from './invite.js';
import type { OpenSocket } from './socket.js';

export const SUBPROTOCOL = 'mercurius-device.1';
/** the largest text of the protocol either side sends */
export const MAX_TEXT = 1 << 20;
export const HANDSHAKE_TIMEOUT = 30_000;
/** a message of the handshake is small: anything larger is not the server */
export const MAX_HANDSHAKE_MESSAGE = 16 * 1024;
/**
 * Denials that will not change by trying again. Only "revoked" means the device is gone for good (401: forget the
 * key); the rest — a changed instance key or address, a spent code — stop the client but keep the key (403).
 */
export const FOR_GOOD: ReadonlySet<string> = new Set(['auth', 'enroll', 'role', 'version', 'pending_limit']);
export const REVOKED = 401;
export const REFUSED = 403;

export type Policy = { ping: number; pong: number; frame: number; window: number; streams: number };

/** The device as the dial sees it: its public key, the pinned server key and a way to sign. */
export interface DeviceIdentity {
  publicPem: string;
  /** `SHA256:` and 64 hex of the server key the person pinned */
  serverKey: string;
  /** ECDSA P-256 over SHA-256 of the UTF-8 data, DER in base64 */
  sign(data: string): Promise<string>;
}

/** A key of WebCrypto, in the terms of `crypto.subtle` itself: the DOM and Node name the type differently. */
export type SubtleKey = Parameters<typeof crypto.subtle.sign>[1];
export type SubtleKeyPair = { privateKey: SubtleKey; publicKey: SubtleKey };

const ALGO = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIGN = { name: 'ECDSA', hash: 'SHA-256' } as const;
const encoder = new TextEncoder();

export const toBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary);
};
export const fromBase64 = (b64: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const hex = (bytes: ArrayBuffer): string => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');

/** A new key pair: the private key never leaves WebCrypto. */
export async function generateKey(): Promise<SubtleKeyPair> {
  return await crypto.subtle.generateKey(ALGO, false, ['sign', 'verify']);
}

export async function publicPem(key: SubtleKey): Promise<string> {
  const der = new Uint8Array(await crypto.subtle.exportKey('spki', key));
  const lines = toBase64(der).match(/.{1,64}/g) ?? [];
  return `-----BEGIN PUBLIC KEY-----\n${lines.join('\n')}\n-----END PUBLIC KEY-----\n`;
}

const pemDer = (pem: string): Uint8Array<ArrayBuffer> => fromBase64(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''));

/** `SHA256:` and 64 hex of the DER public key; throws on a key that is not P-256. */
export async function fingerprintOf(pem: string): Promise<string> {
  const der = pemDer(pem);
  await crypto.subtle.importKey('spki', der, ALGO, true, ['verify']);
  return 'SHA256:' + hex(await crypto.subtle.digest('SHA-256', der));
}

/** ECDSA r‖s (WebCrypto) → DER (the protocol). */
export function rawToDer(raw: Uint8Array): Uint8Array {
  const int = (half: Uint8Array): number[] => {
    let i = 0;
    while (i < half.length - 1 && half[i] === 0) {
      i++;
    }
    const v = [...half.slice(i)];
    return (v[0] ?? 0) & 0x80 ? [0, ...v] : v;
  };
  const r = int(raw.slice(0, 32));
  const s = int(raw.slice(32, 64));
  const body = [0x02, r.length, ...r, 0x02, s.length, ...s];
  return new Uint8Array([0x30, body.length, ...body]);
}

/** DER (the protocol) → r‖s (WebCrypto); null — not a signature of P-256. */
export function derToRaw(der: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (der.length < 8 || der[0] !== 0x30 || der[1] !== der.length - 2) {
    return null;
  }
  const out = new Uint8Array(64);
  let at = 2;
  for (const half of [0, 1]) {
    if (der[at] !== 0x02) {
      return null;
    }
    const len = der[at + 1] ?? 0;
    let v = der.slice(at + 2, at + 2 + len);
    at += 2 + len;
    while (v.length > 32 && v[0] === 0) {
      v = v.slice(1);
    }
    if (v.length > 32 || v.length === 0) {
      return null;
    }
    out.set(v, half * 32 + (32 - v.length));
  }
  return at === der.length ? out : null;
}

export async function sign(key: SubtleKey, data: string): Promise<string> {
  const raw = new Uint8Array(await crypto.subtle.sign(SIGN, key, encoder.encode(data)));
  return toBase64(rawToDer(raw));
}

export async function verify(pem: string, data: string, signature: string): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey('spki', pemDer(pem), ALGO, false, ['verify']);
    const raw = derToRaw(fromBase64(signature));
    return raw !== null && await crypto.subtle.verify(SIGN, key, raw, encoder.encode(data));
  } catch {
    return false;
  }
}

/** The identity of a device whose private key is a WebCrypto key (the browser). */
export const webCryptoIdentity = (privateKey: SubtleKey, publicKeyPem: string, serverKey: string): DeviceIdentity =>
  ({ publicPem: publicKeyPem, serverKey, sign: (data) => sign(privateKey, data) });

export const serverData = (aud: string, clientNonce: string, serverNonce: string, clientFp: string): string =>
  ['mercurius-device-server', aud, clientNonce, serverNonce, clientFp].join('\n');

export const clientData = (aud: string, serverNonce: string, clientNonce: string, serverFp: string): string =>
  ['mercurius-device-client', aud, serverNonce, clientNonce, serverFp].join('\n');

const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/** The server's link params (the field policy) within the bounds the protocol allows. */
export function validPolicy(p: unknown): p is Policy {
  if (!isObj(p)) {
    return false;
  }
  const { ping, pong, frame, window, streams } = p;
  return whole(ping) && ping >= 5 && ping <= 300 && whole(pong) && pong >= 1 && pong <= ping
    && whole(frame) && frame >= 1024 && frame <= 1 << 20 && whole(window) && window >= frame && window <= 16 << 20
    && whole(streams) && streams >= 1 && streams <= 256;
}

export const nonce = (): string => toBase64(crypto.getRandomValues(new Uint8Array(32)));

const nonceOk = (v: unknown): v is string => {
  if (typeof v !== 'string' || v.length > 64) {
    return false;
  }
  try {
    return fromBase64(v).length === 32;
  } catch {
    return false;
  }
};

export type DeviceInfo = { os: string; arch: string; host: string; user: string };

export type Ready = { status: string; device: string; policy: Policy };

export interface DeviceDialOptions {
  identity: DeviceIdentity;
  openSocket: OpenSocket;
  /** the client's name and version, e.g. `mercurius-web/0.2.0` */
  client: string;
  info: DeviceInfo;
  /** the one-time code for the first connection, asked once per dial; undefined — the device is known */
  enroll?: () => string | undefined;
  /** the server let the device in; status "pending" — it waits for the owner's card */
  onReady?: (ready: Ready) => void;
  clock?: Clock;
}

const cut = (s: string, max: number): string => s.slice(0, max);

/**
 * A dial over /connect/ws as a device of type "chat": the handshake, then the texts of JSON-RPC as they are. The
 * server key the person pinned is checked, and the server's signature verified, before the device signs anything.
 */
export function deviceDial(options: DeviceDialOptions): Dial {
  const clock = options.clock ?? systemClock;
  return (url: string, _key: string, events: LinkEvents) => {
    const { identity } = options;
    let done = false;
    let ready = false;
    let serverNonce = '';
    const clientNonce = nonce();
    const aud = audience(url);
    let cancelTimer: () => void = () => undefined;
    /** the policy of the challenge, kept until the server says ready */
    let pendingPolicy: Policy | null = null;

    function finish(refused?: number): void {
      cancelTimer();
      if (!done) {
        done = true;
        socket.close();
        events.closed(refused);
      }
    }

    const handshake = async (m: Obj): Promise<void> => {
      if (m.type === 'denied') {
        finish(m.code === 'revoked' ? REVOKED : typeof m.code === 'string' && FOR_GOOD.has(m.code) ? REFUSED : undefined);
        return;
      }
      if (m.type === 'challenge' && serverNonce === '') {
        // the server proves the key the person pinned, for this very connection, before the device signs anything
        const theirs = typeof m.key === 'string' && m.key.length <= 4096 ? await fingerprintOf(m.key).catch(() => '') : '';
        if (theirs === '' || theirs !== identity.serverKey) {
          finish(REFUSED);
          return;
        }
        const me = await fingerprintOf(identity.publicPem);
        if (m.protocol !== 1 || !nonceOk(m.nonce) || !validPolicy(m.policy) || typeof m.signature !== 'string'
          || !(await verify(String(m.key), serverData(aud, clientNonce, m.nonce, me), m.signature))) {
          finish(REFUSED);
          return;
        }
        serverNonce = m.nonce;
        const policy = m.policy;
        const signature = await identity.sign(clientData(aud, serverNonce, clientNonce, identity.serverKey));
        if (!done) {
          socket.send(JSON.stringify({ type: 'auth', signature }));
          pendingPolicy = policy;
        }
        return;
      }
      if (m.type === 'ready' && serverNonce !== '' && pendingPolicy !== null) {
        cancelTimer();
        ready = true;
        const status = typeof m.status === 'string' ? cut(m.status, 32) : 'active';
        options.onReady?.({
          status,
          device: typeof m.device === 'string' ? cut(m.device, 32) : '',
          policy: pendingPolicy,
        });
        // a pending device waits for the owner's card: the server takes no calls from it and closes it once approved
        events.open(status);
        return;
      }
      finish();
    };

    let queue: Promise<void> = Promise.resolve();
    const socket = options.openSocket(url, SUBPROTOCOL, {
      open: (protocol) => {
        if (done) {
          return;
        }
        if (protocol !== SUBPROTOCOL) {
          finish();
          return;
        }
        const code = options.enroll?.();
        socket.send(JSON.stringify({
          type: 'hello', protocol: { min: 1, max: 1 }, client: options.client, role: 'chat', key: identity.publicPem,
          nonce: clientNonce, info: options.info, capabilities: [], ...(code === undefined ? {} : { enroll: code }),
        }));
      },
      text: (data) => {
        // every text waits its turn: the handshake is asynchronous (WebCrypto), and a text of JSON-RPC may come in the
        // same network read as `ready`, before the handshake has handled it — whether it is over is decided in turn
        queue = queue.then(() => {
          if (done) {
            return;
          }
          if (ready) {
            // JSON-RPC: the caller parses it; only the size is the link's
            if (data.length > MAX_TEXT) {
              finish();
            } else {
              events.message(data);
            }
            return;
          }
          const m = data.length <= MAX_HANDSHAKE_MESSAGE ? parseObject(data) : null;
          if (m === null) {
            finish();
            return;
          }
          return handshake(m);
        }).catch(() => finish());
      },
      binary: () => finish(),
      closed: () => finish(),
    });
    cancelTimer = clock.later(HANDSHAKE_TIMEOUT, () => finish());

    return {
      send: (text: string) => {
        if (!ready || done || utf8Length(text) > MAX_TEXT) {
          return false;
        }
        socket.send(text);
        return true;
      },
      close: () => {
        if (!done) {
          done = true;
          cancelTimer();
          socket.close();
        }
      },
    };
  };
}
