// Signing in through Telegram over HTTP of the agent: the link to the bot (with its QR and the number the person picks
// in the bot) and Telegram OpenID Connect. Each way ends the same: a one-time code bound to the key made on this
// device, and the device enters by /connect/ws. The key itself never leaves the device; only its public half is sent.
// spec: brief/client-app.md#вход-в-клиентское-приложение (main repository)
import { ref, type Ref } from 'vue';
import { systemClock, type Clock } from '../protocol/index.js';

/** the code of a sign-in that worked: the device enters with it and pins the server key */
export type LoginCode = { code: string; serverKey: string; owner: boolean };
/** a started sign-in through the bot: the link (and its QR), the number to pick in the bot, the secret to ask by */
export type BotStart = { request: string; link: string; digits: number };
export type BotPoll = { state: 'waiting' | 'refused' | 'expired' } | ({ state: 'ready' } & LoginCode);

/** an answer of these entrances is small; anything bigger is not read */
const MAX_ANSWER = 8192;
/** the server allows 60 polls a minute from an address */
export const POLL_EVERY = 2000;
/** this many failed polls in a row (no network, the agent restarts) and the sign-in gives up */
const POLL_FAILS = 10;

type Json = Record<string, unknown>;

/** Posts JSON to an entrance of the agent; the answer object, or the error key (`network`, `unknown`, the server's). */
async function post(fetchFn: typeof fetch, url: string, body: Json, withCookie: boolean): Promise<{ ok: true; body: Json } | { ok: false; error: string }> {
  let res: Response;
  try {
    res = await fetchFn(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      // the cookie of OpenID Connect binds the return to this browser; the bot way needs none
      credentials: withCookie ? 'same-origin' : 'omit',
      cache: 'no-store',
      redirect: 'error',
    });
  } catch {
    return { ok: false, error: 'network' };
  }
  let v: unknown;
  try {
    const text = await res.text();
    v = text.length <= MAX_ANSWER ? JSON.parse(text) : null;
  } catch {
    v = null;
  }
  const o = typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Json : null;
  if (!res.ok || o === null) {
    const error = o?.error;
    return { ok: false, error: typeof error === 'string' && /^[a-z_]{1,32}$/.test(error) ? error : 'unknown' };
  }
  return { ok: true, body: o };
}

function codeOf(o: Json): LoginCode | null {
  const { code, server_key: serverKey, owner } = o;
  return typeof code === 'string' && code !== '' && typeof serverKey === 'string' && serverKey !== ''
    ? { code, serverKey, owner: owner === true }
    : null;
}

/** `POST /web/login/start`: the link to the bot for the key of this device; `device` — its own short description. */
export async function startBotLogin(origin: string, publicPem: string, device: string, fetchFn: typeof fetch = fetch): Promise<BotStart | string> {
  const got = await post(fetchFn, origin + '/web/login/start', { key: publicPem, device }, false);
  if (!got.ok) {
    return got.error;
  }
  const { request, link, digits } = got.body;
  // only a link to Telegram is shown and opened: the answer names where the person goes
  return typeof request === 'string' && request !== '' && typeof link === 'string' && /^https:\/\/t\.me\/[A-Za-z0-9_]+\?start=[A-Za-z0-9_-]{1,64}$/.test(link)
    && typeof digits === 'number' && Number.isInteger(digits) && digits >= 10 && digits <= 99
    ? { request, link, digits }
    : 'unknown';
}

/** `POST /web/login/poll`: how the sign-in through the bot goes; the code is given once. */
export async function pollBotLogin(origin: string, request: string, fetchFn: typeof fetch = fetch): Promise<BotPoll | string> {
  const got = await post(fetchFn, origin + '/web/login/poll', { request }, false);
  if (!got.ok) {
    return got.error;
  }
  const state = got.body.state;
  if (state === 'waiting' || state === 'refused' || state === 'expired') {
    return { state };
  }
  const code = state === 'ready' ? codeOf(got.body) : null;
  return code === null ? 'unknown' : { state: 'ready', ...code };
}

/** `POST /web/telegram/oidc/start`: the address of Telegram to go to; the agent sets the cookie of this sign-in. */
export async function startOidc(origin: string, publicPem: string, fetchFn: typeof fetch = fetch): Promise<string> {
  const got = await post(fetchFn, origin + '/web/telegram/oidc/start', { key: publicPem }, true);
  if (!got.ok) {
    return got.error;
  }
  const url = got.body.url;
  // the browser leaves for Telegram only
  return typeof url === 'string' && url.startsWith('https://oauth.telegram.org/') ? url : 'unknown';
}

/** `POST /web/telegram/oidc/result`: the code of the sign-in that came back with this number, with the cookie. */
export async function oidcResult(origin: string, result: string, fetchFn: typeof fetch = fetch): Promise<LoginCode | string> {
  const got = await post(fetchFn, origin + '/web/telegram/oidc/result', { result }, true);
  if (!got.ok) {
    return got.error;
  }
  const error = got.body.error;
  return codeOf(got.body) ?? (typeof error === 'string' && /^[a-z_]{1,32}$/.test(error) ? error : 'unknown');
}

/** The number of a return from Telegram (`?login=…`), taken from the address and wiped from the history at once. */
export function takeLoginResult(location: { search: string; hash: string }, history?: { replaceState(data: unknown, unused: string, url?: string): void }, path = '/'): string | null {
  const params = new URLSearchParams(location.search);
  const result = params.get('login');
  if (result === null) {
    return null;
  }
  history?.replaceState(null, '', path + location.hash);
  return /^[A-Za-z0-9_-]{8,128}$/.test(result) ? result : null;
}

export type BotLoginPhase = 'idle' | 'starting' | 'waiting' | 'ready' | 'refused' | 'expired' | 'failed';

export interface BotLogin {
  readonly phase: Ref<BotLoginPhase>;
  /** the link and the number while it waits */
  readonly start: Ref<BotStart | null>;
  /** the error key when it failed */
  readonly error: Ref<string>;
  /** Starts (again): a new request for the key of this device. */
  begin(): Promise<void>;
  /** Stops asking: the page closed the way or left. */
  cancel(): void;
}

export interface BotLoginOptions {
  origin: string;
  publicPem: string;
  device: string;
  /** the code came: the device enters with it */
  onCode: (code: LoginCode) => void;
  fetch?: typeof fetch;
  clock?: Clock;
}

/**
 * The sign-in through the bot as the screen follows it: start, then a poll every two seconds until the person
 * decided in the bot, the request expired, or the agent stopped answering.
 */
export function createBotLogin(o: BotLoginOptions): BotLogin {
  const fetchFn = o.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const clock = o.clock ?? systemClock;
  const phase = ref<BotLoginPhase>('idle');
  const start = ref<BotStart | null>(null);
  const error = ref('');
  let stopTimer: (() => void) | null = null;
  /** each begin is a new run: a poll of an older one changes nothing */
  let run = 0;
  let fails = 0;

  const halt = (): void => {
    stopTimer?.();
    stopTimer = null;
  };

  const fail = (key: string): void => {
    halt();
    phase.value = 'failed';
    error.value = key;
  };

  function schedule(mine: number, request: string): void {
    stopTimer = clock.later(POLL_EVERY, () => {
      void poll(mine, request);
    });
  }

  async function poll(mine: number, request: string): Promise<void> {
    const got = await pollBotLogin(o.origin, request, fetchFn);
    if (mine !== run) {
      return;
    }
    if (typeof got === 'string') {
      // a passing failure keeps asking; too many in a row, or a refusal of the request itself, ends it
      fails += 1;
      if (got === 'bad_request' || fails >= POLL_FAILS) {
        fail(got);
      } else {
        schedule(mine, request);
      }
      return;
    }
    fails = 0;
    if (got.state === 'waiting') {
      schedule(mine, request);
      return;
    }
    halt();
    start.value = null;
    phase.value = got.state;
    if (got.state === 'ready') {
      o.onCode({ code: got.code, serverKey: got.serverKey, owner: got.owner });
    }
  }

  return {
    phase,
    start,
    error,
    async begin() {
      halt();
      const mine = ++run;
      fails = 0;
      phase.value = 'starting';
      error.value = '';
      start.value = null;
      const got = await startBotLogin(o.origin, o.publicPem, o.device, fetchFn);
      if (mine !== run) {
        return;
      }
      if (typeof got === 'string') {
        fail(got);
        return;
      }
      start.value = got;
      phase.value = 'waiting';
      schedule(mine, got.request);
    },
    cancel() {
      run += 1;
      halt();
      phase.value = 'idle';
      start.value = null;
    },
  };
}
