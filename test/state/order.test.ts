// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { decodePage } from '../../src/protocol/api.js';
import { decodeEvent, type ChatEvent, type ChatMessage, type Step } from '../../src/protocol/events.js';
import { emptyConversation, eventApplied, liveStream, newerLoaded, pageLoaded, takenBack, type Conversation } from '../../src/state/index.js';

// spec: brief/client-app.md#порядок-ленты (main repository)
const msg = (id: string, author: 'bot' | 'person' = 'bot', steps?: Step[]): ChatMessage =>
  ({ id, author, member: null, name: author === 'bot' ? 'M' : 'Ann', text: id, replyTo: null, buttons: [], files: [], at: null, editedAt: null, ...(steps === undefined ? {} : { steps }) });
const step = (id: string, state: Step['state'] = 'done'): Step => ({ id, title: id, state });
let seq = 0;
const e = (rest: Record<string, unknown>): ChatEvent => ({ chat: 'ws:c1', seq: ++seq, ...rest }) as ChatEvent;
const run = (id: string) => e({ type: 'stream.step', stream: 's', step: id, title: id, state: 'running' });
const done = (id: string) => e({ type: 'stream.step', stream: 's', step: id, title: id, state: 'done' });
const says = (id: string) => e({ type: 'message', message: msg(id) });
const asks = (id: string) => e({ type: 'message', message: msg(id, 'person') });
const waits = (id: string) => e({ type: 'note', message: id, state: 'waiting' });
const taken = (id: string, moved = true) => e({ type: 'note', message: id, state: 'taken', moved });
const apply = (c: Conversation, ...events: ChatEvent[]) => events.reduce((x, ev) => eventApplied(x, ev, 'M'), c);
const working = () => apply(emptyConversation('ws:c1'), asks('q'), e({ type: 'status', status: 'working' }));
/** the chat from top to bottom: `(steps)message`, `| tail`, `~ held`, `?` — waits */
const seen = (c: Conversation): string => {
  const ids = (s: Step[] | undefined): string => (s === undefined || s.length === 0 ? '' : '(' + s.map(x => x.id + (x.state === 'running' ? '…' : '')).join(' ') + ')');
  const apart = new Set(c.held.map(h => h.id));
  return [...c.messages.filter(m => !apart.has(m.id)).map(m => ids(m.steps) + m.id), ...(c.tail.length > 0 ? ['| ' + ids(c.tail)] : []), ...c.held.map(h => '~' + h.id + (c.waiting.includes(h.id) ? '?' : ''))].join(' ');
};

describe('the order of a chat', () => {
  it('a message of the agent takes what has ended before it, what runs stays in the tail', () => {
    const c = apply(working(), done('a'), run('b'), says('m1'));
    expect(seen(c)).toBe('q (a)m1 | (b…)');
    expect(seen(apply(c, done('b'), run('b1'), e({ type: 'stream.step', stream: 's', step: 'b1', title: 'x', state: 'done' }), says('m2')))).toBe('q (a)m1 (b)m2');
  });

  it('a message sent during the turn stays under the work until the model takes it, then stands after all done by then', () => {
    let c = apply(working(), done('a'), asks('n'));
    expect(seen(c)).toBe('q | (a) ~n');
    c = apply(c, waits('n'), done('b'), run('d'));
    expect(seen(c)).toBe('q | (a b d…) ~n?');
    c = apply(c, taken('n'), done('d'), done('f'), says('end'));
    expect(seen(c)).toBe('q (a b)n (d f)end');
  });

  it('a message of the agent goes above what waits', () => {
    const c = apply(working(), done('a'), asks('n'), waits('n'), done('b'), says('m1'), done('d'), taken('n'), done('f'));
    expect(seen(c)).toBe('q (a b)m1 (d)n | (f)');
  });

  it('several taken at once: the first has the work over it', () => {
    const c = apply(working(), done('a'), asks('n'), waits('n'), asks('k'), waits('k'), done('b'), taken('n'), taken('k'));
    expect(seen(c)).toBe('q (a b)n k');
  });

  it('let go by a stop, it stays where it was sent with what was done before it', () => {
    const c = apply(working(), done('a'), asks('n'), waits('n'), done('b'), says('m1'), taken('n', false));
    expect(seen(c)).toBe('q (a)n (b)m1');
  });

  it('the agent never said that it waits: the next message or the end of the turn puts it in its place', () => {
    expect(seen(apply(working(), done('a'), asks('n'), done('b'), says('m1')))).toBe('q (a)n (b)m1');
    expect(seen(apply(working(), done('a'), asks('n'), done('b'), run('d'), run('w2'), e({ type: 'status', status: 'idle' })))).toBe('q (a)n | (b)');
  });

  it('a shared chat and another messenger hold nothing until the agent says that it waits', () => {
    const c = eventApplied(apply(working(), done('a')), asks('n'), 'M', true);
    expect(seen(c)).toBe('q (a)n');
    expect(seen(apply(c, done('b'), waits('n')))).toBe('q | (a b) ~n?');
    const place = apply({ ...emptyConversation('telegram:1'), status: 'working' }, done('a'), asks('n'));
    expect(seen(place)).toBe('(a)n');
  });

  it('the first message of the next turn is moved under the answer it was sent before', () => {
    const c = apply(working(), done('a'), asks('n'), waits('n'), says('end'), e({ type: 'status', status: 'idle' }), taken('n'));
    expect(seen(c)).toBe('q (a)end n');
  });

  it('deleted: the steps of the agent go with its message, those over a person stay', () => {
    const c = apply(working(), done('a'), asks('n'), waits('n'), taken('n'), done('b'), says('m1'), done('d'));
    expect(seen(apply(c, e({ type: 'delete', id: 'm1' })))).toBe('q (a)n | (d)');
    expect(seen(apply(c, e({ type: 'delete', id: 'n' })))).toBe('q (a b)m1 | (d)');
    expect(seen(apply(working(), done('a'), asks('n'), waits('n'), taken('n'), done('b'), e({ type: 'delete', id: 'n' })))).toBe('q | (a b)');
    expect(seen(takenBack(apply(working(), done('a'), asks('n'), waits('n')), ['n'], ['n']))).toBe('q | (a)');
  });

  it('a thought is a step with its words, and the answer is written anew after it', () => {
    let c = apply(working(), e({ type: 'stream.start', stream: 's', text: '' }), e({ type: 'stream.delta', stream: 's', text: 'Let me look', from: 1 }));
    const told = decodeEvent({ chat: 'ws:c1', seq: 90, type: 'stream.step', payload: { type: 'stream.step', stream: 's', step: 'k1', title: '', state: 'done', tool: 'thought', kind: 'thought', target: '', text: 'Let me look', run: 5 } });
    c = apply(c, told!);
    expect(liveStream(c)?.text).toBe('');
    expect(c.tail[0]?.info).toMatchObject({ kind: 'thought', text: 'Let me look', run: 5 });
  });

  it('the beginning of a turn does not move later while it goes on', () => {
    const at = (iso: string) => e({ type: 'status', status: 'working', since: iso });
    const c = apply(emptyConversation('ws:c1'), at('2026-12-10T10:00:00+00:00'), at('2026-12-10T10:09:00+00:00'));
    expect(c.since).toBe(Date.parse('2026-12-10T10:00:00+00:00'));
    expect(apply(c, e({ type: 'status', status: 'idle' }), at('2026-12-10T10:09:00+00:00')).since).toBe(Date.parse('2026-12-10T10:09:00+00:00'));
  });
});

describe('the end of a chat read from a page', () => {
  const wire = (id: string, state = 'done') => ({ step: id, state, tool: 'read_file', kind: 'read', target: '' });
  const page = (items: ChatMessage[], rest: Record<string, unknown>) => ({ ...decodePage({ items: [], next: null, ...rest })!, items });

  it('opened in the middle of a turn, it shows what was done, what runs and what waits', () => {
    const c = pageLoaded(emptyConversation('ws:c1'), page([msg('q', 'person'), msg('n', 'person')], { working: '2026-12-10T10:00:00+00:00', waiting: ['n'], tail: [wire('a'), wire('b', 'running')] }), false);
    expect(seen(c)).toBe('q | (a b…) ~n?');
    expect(seen(apply(c, done('b'), taken('n'), done('d')))).toBe('q (a b)n | (d)');
  });

  it('keeps what ended or began after the page was answered', () => {
    const live = apply(working(), done('a'), done('b'), run('d'));
    expect(seen(pageLoaded(live, page([msg('q', 'person')], { working: 'x', tail: [wire('a'), wire('b', 'running')] }), false))).toBe('q | (a b d…)');
    const more = apply(live, says('m1'));
    expect(seen(pageLoaded(more, page([msg('q', 'person')], { working: 'x', tail: [wire('a'), wire('b', 'running')] }), false))).toBe('q (a b)m1 | (d…)');
  });

  it('what the page still had in the tail is over the message that came meanwhile, before its own steps', () => {
    const live = apply(emptyConversation('ws:c1'), done('c'), says('m1'));
    expect(seen(pageLoaded(live, page([msg('q', 'person')], { working: 'x', tail: [wire('a'), wire('b')] }), false))).toBe('q (a b c)m1');
  });

  it('keeps the steps that came while the page was on its way, with none in common', () => {
    const live = apply(working(), done('a'));
    const later = apply(live, done('b'));
    expect(seen(pageLoaded(later, page([msg('q', 'person')], { working: 'x', tail: [] }), false, new Set(['a'])))).toBe('q | (b)');
  });

  it('a newer page that reaches the end says nothing of who waits: it is kept', () => {
    const c = { ...apply(working(), done('a'), asks('n'), waits('n')), newer: 5 };
    const cut = { ...c, messages: c.messages.filter(m => m.id !== 'n') };
    expect(seen(newerLoaded(cut, page([msg('n', 'person')], { prev: null, tail: [wire('a')] }), 5))).toBe('q | (a) ~n?');
  });

  it('drops live steps the page does not know when the turn has ended, and those of an older agent', () => {
    const live = apply(working(), done('a'), run('b'));
    expect(seen(pageLoaded(live, page([msg('q', 'person'), msg('m1', 'bot', [step('a'), step('b')])], { working: null, tail: [] }), false))).toBe('q (a b)m1');
    expect(seen(pageLoaded(live, page([msg('q', 'person')], { working: 'x' }), false))).toBe('q');
  });
});
