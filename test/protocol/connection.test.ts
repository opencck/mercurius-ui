// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { Connection, type Dial, type LinkEvents, type State } from '../../src/protocol/connection.js';

type Timer = { at: number; fn: () => void };

function harness() {
  const links: { url: string; key: string; ev: LinkEvents; sent: string[]; closed: boolean }[] = [];
  const states: [State, string?][] = [];
  const texts: string[] = [];
  const timers: Timer[] = [];
  const dial: Dial = (url, key, ev) => {
    const link = { url, key, ev, sent: [] as string[], closed: false };
    links.push(link);
    return { send: (t: string) => { link.sent.push(t); return true; }, close: () => { link.closed = true; } };
  };
  const connection = new Connection(dial, {
    state: (s, d) => states.push(d === undefined ? [s] : [s, d]),
    text: (t) => texts.push(t),
  }, {
    later: (ms, fn) => { const t = { at: ms, fn }; timers.push(t); return () => { timers.splice(timers.indexOf(t), 1); }; },
  });
  return { connection, links, states, texts, timers };
}

describe('Connection', () => {
  it('connects, reports online and hands over the texts of the link', () => {
    const h = harness();
    h.connection.start('wss://a/connect/ws', 'mk_x');
    expect(h.links[0]?.key).toBe('mk_x');
    h.links[0]!.ev.open();
    h.links[0]!.ev.message('{"jsonrpc":"2.0"}');
    expect(h.states).toEqual([['connecting'], ['online']]);
    expect(h.texts).toEqual(['{"jsonrpc":"2.0"}']);
  });

  it('dials again after a break, waiting longer each time and starting over once online', () => {
    const h = harness();
    h.connection.start('wss://a/connect/ws', '');
    h.links[0]!.ev.closed();
    expect(h.timers.map(t => t.at)).toEqual([1000]);
    h.timers.shift()!.fn();
    h.links[1]!.ev.closed();
    expect(h.timers.map(t => t.at)).toEqual([2000]);
    h.timers.shift()!.fn();
    h.links[2]!.ev.open();
    h.links[2]!.ev.closed();
    expect(h.timers.map(t => t.at)).toEqual([1000]);
  });

  // spec: brief/connections.md#причина-потери-связи (main repository)
  it('tells in a word why the link went', () => {
    const h = harness();
    h.connection.start('wss://a/connect/ws', '');
    h.links[0]!.ev.closed();
    expect(h.states.at(-1), 'it never opened').toEqual(['offline', 'network']);
    h.timers.shift()!.fn();
    h.links[1]!.ev.open();
    h.links[1]!.ev.closed();
    expect(h.states.at(-1), 'it worked').toEqual(['offline', 'closed']);
    h.timers.shift()!.fn();
    h.links[2]!.ev.closed(401);
    expect(h.states.at(-1)).toEqual(['refused', '401']);
  });

  it('never waits longer than a minute', () => {
    const h = harness();
    h.connection.start('wss://a/connect/ws', '');
    for (let i = 0; i < 12; i++) {
      h.links[i]!.ev.closed();
      h.timers.shift()!.fn();
    }
    h.links[12]!.ev.closed();
    expect(h.timers[0]?.at).toBe(60_000);
  });

  it('stops for good when the agent refuses the device', () => {
    for (const code of [401, 403]) {
      const h = harness();
      h.connection.start('wss://a/connect/ws', '');
      h.links[0]!.ev.closed(code);
      expect(h.states.at(-1)).toEqual(['refused', String(code)]);
      expect(h.timers).toEqual([]);
    }
  });

  it('keeps a pending device off the protocol and dials again at once when the server closes it', () => {
    const h = harness();
    h.connection.start('wss://a/connect/ws', '');
    h.links[0]!.ev.closed();
    h.timers.shift()!.fn();
    h.links[1]!.ev.closed();
    h.timers.shift()!.fn();
    h.links[2]!.ev.open('pending');
    expect(h.states.at(-1)).toEqual(['pending']);
    expect(h.connection.isOnline).toBe(false);
    expect(h.connection.send('x')).toBe(false);
    h.links[2]!.ev.closed();
    expect(h.timers.map(t => t.at)).toEqual([1000]);
    h.timers.shift()!.fn();
    h.links[3]!.ev.open('active');
    expect(h.states.at(-1)).toEqual(['online']);
  });

  it('sends only while online', () => {
    const h = harness();
    h.connection.start('wss://a/connect/ws', '');
    expect(h.connection.send('x')).toBe(false);
    h.links[0]!.ev.open();
    expect(h.connection.send('x')).toBe(true);
    expect(h.links[0]!.sent).toEqual(['x']);
  });

  it('stop closes the link and cancels a pending dial; a late event of the old link changes nothing', () => {
    const h = harness();
    h.connection.start('wss://a/connect/ws', '');
    const old = h.links[0]!;
    old.ev.closed();
    h.connection.stop();
    expect(h.timers).toEqual([]);
    expect(h.states.at(-1)).toEqual(['idle']);
    old.ev.open();
    old.ev.message('late');
    expect(h.texts).toEqual([]);
    expect(h.states.at(-1)).toEqual(['idle']);
  });

  it('restart drops a link that stopped answering and dials again after the pause', () => {
    const h = harness();
    h.connection.start('wss://a/connect/ws', '');
    h.links[0]!.ev.open();
    h.connection.restart();
    expect(h.links[0]!.closed).toBe(true);
    expect(h.states.at(-1)).toEqual(['offline', 'silent']);
    h.links[0]!.ev.closed();
    expect(h.timers.map(t => t.at)).toEqual([1000]);
  });

  it('uses the dial given to start instead of the default one', () => {
    const h = harness();
    const used: string[] = [];
    h.connection.start('wss://a/connect/ws', '', (url, _key, ev) => {
      used.push(url);
      ev.open();
      return { send: () => true, close: () => undefined };
    });
    expect(used).toEqual(['wss://a/connect/ws']);
    expect(h.links).toEqual([]);
    expect(h.states.at(-1)).toEqual(['online']);
  });
});
