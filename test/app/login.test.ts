import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import {
  createBotLogin, oidcResult, pollBotLogin, POLL_EVERY, startBotLogin, startOidc, takeLoginResult, type LoginCode,
} from '../../src/app/login.js';
import TelegramSignIn from '../../src/components/TelegramSignIn.vue';

const LINK = 'https://t.me/mercurius_bot?start=login_AbC-_12';

function answer(status: number, body: unknown): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
}

const bodyOf = (init?: RequestInit): string => (typeof init?.body === 'string' ? init.body : '{}');

/** a fetch that answers by path; it records what was asked */
function fake(routes: Record<string, (body: Record<string, unknown>) => Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = vi.fn((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = input instanceof Request ? input.url : input.toString();
    calls.push({ url, init: init ?? {} });
    const route = routes[new URL(url).pathname];
    if (route === undefined) {
      return Promise.reject(new TypeError('network'));
    }
    return Promise.resolve(route(JSON.parse(bodyOf(init)) as Record<string, unknown>));
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

/** a clock the test moves by hand */
function manualClock() {
  let timers: { at: number; fn: () => void }[] = [];
  let now = 0;
  return {
    later(ms: number, fn: () => void) {
      const timer = { at: now + ms, fn };
      timers.push(timer);
      return () => {
        timers = timers.filter(x => x !== timer);
      };
    },
    async tick(ms: number) {
      now += ms;
      const due = timers.filter(x => x.at <= now);
      timers = timers.filter(x => x.at > now);
      for (const x of due) {
        x.fn();
      }
      await new Promise(r => setTimeout(r, 0));
    },
    get pending() {
      return timers.length;
    },
  };
}

describe('the HTTP entrances of signing in through Telegram', () => {
  it('starts the bot way with the public key and keeps only a link to t.me', async () => {
    const f = fake({ '/web/login/start': () => answer(200, { request: 'r1', link: LINK, digits: 42 }) });
    expect(await startBotLogin('https://a.example', 'PEM', 'Chrome', f.fn)).toEqual({ request: 'r1', link: LINK, digits: 42 });
    expect(JSON.parse(bodyOf(f.calls[0]!.init))).toEqual({ key: 'PEM', device: 'Chrome' });
    // the bot way needs no cookie
    expect(f.calls[0]!.init.credentials).toBe('omit');
    const evil = fake({ '/web/login/start': () => answer(200, { request: 'r1', link: 'https://evil.example/?start=x', digits: 42 }) });
    expect(await startBotLogin('https://a.example', 'PEM', '', evil.fn)).toBe('unknown');
    const odd = fake({ '/web/login/start': () => answer(200, { request: 'r1', link: LINK, digits: 7 }) });
    expect(await startBotLogin('https://a.example', 'PEM', '', odd.fn)).toBe('unknown');
  });

  it('tells the error of the server, or a plain one for a strange answer', async () => {
    const f = fake({ '/web/login/start': () => answer(429, { error: 'too_many' }) });
    expect(await startBotLogin('https://a.example', 'PEM', '', f.fn)).toBe('too_many');
    const g = fake({ '/web/login/start': () => answer(500, { error: '<b>boom</b>' }) });
    expect(await startBotLogin('https://a.example', 'PEM', '', g.fn)).toBe('unknown');
    const big = fake({ '/web/login/start': () => answer(200, JSON.stringify({ request: 'x'.repeat(9000), link: LINK, digits: 42 })) });
    expect(await startBotLogin('https://a.example', 'PEM', '', big.fn)).toBe('unknown');
    expect(await startBotLogin('https://a.example', 'PEM', '', fake({}).fn)).toBe('network');
  });

  it('polls until ready and takes the code', async () => {
    const f = fake({ '/web/login/poll': () => answer(200, { state: 'ready', code: 'c', server_key: 'sk', owner: true }) });
    expect(await pollBotLogin('https://a.example', 'r1', f.fn)).toEqual({ state: 'ready', code: 'c', serverKey: 'sk', owner: true });
    const w = fake({ '/web/login/poll': () => answer(200, { state: 'waiting' }) });
    expect(await pollBotLogin('https://a.example', 'r1', w.fn)).toEqual({ state: 'waiting' });
    const broken = fake({ '/web/login/poll': () => answer(200, { state: 'ready' }) });
    expect(await pollBotLogin('https://a.example', 'r1', broken.fn)).toBe('unknown');
  });

  it('starts OpenID Connect with the cookie and leaves only for oauth.telegram.org', async () => {
    const f = fake({ '/web/telegram/oidc/start': () => answer(200, { url: 'https://oauth.telegram.org/auth?x=1' }) });
    expect(await startOidc('https://a.example', 'PEM', f.fn)).toBe('https://oauth.telegram.org/auth?x=1');
    expect(f.calls[0]!.init.credentials).toBe('same-origin');
    const evil = fake({ '/web/telegram/oidc/start': () => answer(200, { url: 'https://oauth.telegram.org.evil.example/' }) });
    expect(await startOidc('https://a.example', 'PEM', evil.fn)).toBe('unknown');
    const r = fake({ '/web/telegram/oidc/result': () => answer(200, { code: 'c', server_key: 'sk', owner: false }) });
    expect(await oidcResult('https://a.example', 'n1', r.fn)).toEqual({ code: 'c', serverKey: 'sk', owner: false });
    expect(r.calls[0]!.init.credentials).toBe('same-origin');
    const refused = fake({ '/web/telegram/oidc/result': () => answer(200, { error: 'unknown' }) });
    expect(await oidcResult('https://a.example', 'n1', refused.fn)).toBe('unknown');
  });

  it('takes the number of a return from the address and wipes it', () => {
    const replace = vi.fn();
    expect(takeLoginResult({ search: '?login=Abc_123-xyz', hash: '' }, { replaceState: replace })).toBe('Abc_123-xyz');
    expect(replace).toHaveBeenCalledWith(null, '', '/');
    expect(takeLoginResult({ search: '?login=<script>', hash: '' }, { replaceState: vi.fn() })).toBeNull();
    expect(takeLoginResult({ search: '', hash: '' }, { replaceState: replace })).toBeNull();
    expect(replace).toHaveBeenCalledTimes(1);
  });
});

describe('the sign-in through the bot', () => {
  it('waits, polls every two seconds and gives the code once', async () => {
    let state: Record<string, unknown> = { state: 'waiting' };
    const f = fake({
      '/web/login/start': () => answer(200, { request: 'r1', link: LINK, digits: 42 }),
      '/web/login/poll': () => answer(200, state),
    });
    const clock = manualClock();
    const codes: LoginCode[] = [];
    const login = createBotLogin({ origin: 'https://a.example', publicPem: 'PEM', device: 'web', fetch: f.fn, clock, onCode: c => codes.push(c) });
    await login.begin();
    expect(login.phase.value).toBe('waiting');
    expect(login.start.value?.digits).toBe(42);
    await clock.tick(POLL_EVERY);
    expect(f.calls.filter(c => c.url.endsWith('/poll'))).toHaveLength(1);
    state = { state: 'ready', code: 'c', server_key: 'sk', owner: false };
    await clock.tick(POLL_EVERY);
    expect(login.phase.value).toBe('ready');
    expect(codes).toEqual([{ code: 'c', serverKey: 'sk', owner: false }]);
    expect(clock.pending).toBe(0);
  });

  it('stops on a refusal and on cancel, and a poll of an old run changes nothing', async () => {
    const f = fake({
      '/web/login/start': () => answer(200, { request: 'r1', link: LINK, digits: 42 }),
      '/web/login/poll': () => answer(200, { state: 'refused' }),
    });
    const clock = manualClock();
    const login = createBotLogin({ origin: 'https://a.example', publicPem: 'PEM', device: 'web', fetch: f.fn, clock, onCode: () => undefined });
    await login.begin();
    await clock.tick(POLL_EVERY);
    expect(login.phase.value).toBe('refused');
    await login.begin();
    login.cancel();
    expect(login.phase.value).toBe('idle');
    expect(clock.pending).toBe(0);
  });

  it('keeps asking through a passing failure and gives up after many', async () => {
    const f = fake({ '/web/login/start': () => answer(200, { request: 'r1', link: LINK, digits: 42 }) });
    const clock = manualClock();
    const login = createBotLogin({ origin: 'https://a.example', publicPem: 'PEM', device: 'web', fetch: f.fn, clock, onCode: () => undefined });
    await login.begin();
    for (let i = 0; i < 9; i++) {
      await clock.tick(POLL_EVERY);
    }
    expect(login.phase.value).toBe('waiting');
    await clock.tick(POLL_EVERY);
    expect(login.phase.value).toBe('failed');
    expect(login.error.value).toBe('network');
  });

  it('shows the number, the QR and the way to the bot on the sign-in screen', async () => {
    const f = fake({ '/web/login/start': () => answer(200, { request: 'r1', link: LINK, digits: 42 }), '/web/login/poll': () => answer(200, { state: 'waiting' }) });
    const login = createBotLogin({ origin: 'https://a.example', publicPem: 'PEM', device: 'web', fetch: f.fn, clock: manualClock(), onCode: () => undefined });
    const opened: string[] = [];
    const w = mount(TelegramSignIn, { props: { bot: login, oidc: null, openLink: (u: string) => opened.push(u) } });
    expect(w.text()).toContain('Sign in through the bot');
    expect(w.text()).not.toContain('Sign in with Telegram');
    await w.find('button').trigger('click');
    await new Promise(r => setTimeout(r, 0));
    await nextTick();
    expect(w.find('[data-test="digits"]').text()).toBe('42');
    expect(w.find('svg path').attributes('d')).toMatch(/^M\d/);
    await w.findAll('button').find(b => b.text().includes('Open the bot'))!.trigger('click');
    expect(opened).toEqual([LINK]);
    w.unmount();
    expect(login.phase.value).toBe('idle');
  });

  it('goes to Telegram by OpenID Connect and tells why it could not', async () => {
    const oidc = vi.fn(() => Promise.resolve('too_many'));
    const w = mount(TelegramSignIn, { props: { bot: null, oidc, openLink: () => undefined } });
    await w.find('button').trigger('click');
    await new Promise(r => setTimeout(r, 0));
    expect(oidc).toHaveBeenCalledOnce();
    expect(w.find('[role="alert"]').exists()).toBe(true);
  });

  it('gives the button back when making the key failed', async () => {
    const oidc = vi.fn(() => Promise.reject(new Error('no WebCrypto')));
    const w = mount(TelegramSignIn, { props: { bot: null, oidc, openLink: () => undefined } });
    await w.find('button').trigger('click');
    await new Promise(r => setTimeout(r, 0));
    expect(w.find('[role="alert"]').text()).toContain('could not make a key');
    expect(w.find('button').attributes('disabled')).toBeUndefined();
  });
});
