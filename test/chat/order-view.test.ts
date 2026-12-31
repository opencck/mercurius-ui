import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it } from 'vitest';
import { createDrafts } from '../../src/app/drafts.js';
import { createInputHistory } from '../../src/app/history.js';
import { createImages } from '../../src/app/images.js';
import { createViewer } from '../../src/app/viewer.js';
import ChatFeed from '../../src/chat/ChatFeed.vue';
import ConsolePane from '../../src/console/ConsolePane.vue';
import { memoryStorage } from '../../src/settings/index.js';
import { eventReceived, type Step } from '../../src/state/index.js';
import ViewerPanel from '../../src/viewer/ViewerPanel.vue';
import { chat, fakeSession, message } from './fake-session.js';

// spec: brief/client-app.md#порядок-ленты, brief/client-app.md#мысли-агента (main repository)
const global = { plugins: [ui] };
const images = createImages(() => Promise.resolve('/x'), () => Promise.resolve(null));
const info = (over: Record<string, unknown> = {}) => ({ tool: 'read_file', kind: 'read', target: 'a.md', note: '', reason: '', group: 'read', fold: true, approved: false, detail: null, run: 7, ...over });
const act = (id: string, state: Step['state'] = 'done') => ({ id, title: 'read_file(a.md)', state, info: info() }) as Step;
const thought = (id: string, text: string) => ({ id, title: 'thought', state: 'done', info: info({ tool: 'thought', kind: 'thought', target: '', text }) }) as Step;
let seq = 0;
const ev = (p: Record<string, unknown>) => ({ chat: 'ws:c1', seq: ++seq, ...p }) as never;
const told = (s: Step) => ev({ type: 'stream.step', stream: 's', step: s.id, title: s.title, state: s.state, info: s.info });
const asked = (id: string, text: string) => ev({ type: 'message', message: message(id, { author: 'person', member: 5, text }) });

function start(view: 'chat' | 'console') {
  const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [message('q', { author: 'person', member: 5, text: 'Do it' })] } });
  const viewer = createViewer();
  const props = { session, chat: 'ws:c1', group: false, canWrite: true, buttons: true, images, viewer, openLink: () => undefined, download: null };
  const w = view === 'chat' ? mount(ChatFeed, { props, global, attachTo: document.body })
    : mount(ConsolePane, { props: { ...props, resolveImage: () => null, drafts: createDrafts(), history: createInputHistory(memoryStorage()) }, global, attachTo: document.body });
  const tell = async (...events: never[]) => {
    session.set(s => events.reduce((x, e) => eventReceived(x, 'main', e), s));
    await flushPromises();
  };
  return { session, viewer, w, tell };
}
/** true — the texts stand in the page in this order */
const inOrder = (text: string, ...parts: string[]): boolean => parts.every((p, i) => text.includes(p) && (i === 0 || text.indexOf(parts[i - 1]!) < text.indexOf(p)));

afterEach(() => {
  document.body.innerHTML = '';
});

describe.each(['chat', 'console'] as const)('the order in the %s', (view) => {
  it('thoughts stand between the actions, what was sent meanwhile under the work with a clock, then in its place', async () => {
    const { session, w, tell } = start(view);
    await session.open('ws:c1');
    await tell(ev({ type: 'status', status: 'working' }), ev({ type: 'stream.start', stream: 's', text: '' }), told(thought('k1', 'First idea')), told(act('k2')), told(thought('k3', 'Second idea')), told(act('k4', 'running')),
      ev({ type: 'stream.delta', stream: 's', text: 'Writing now' }), asked('n', 'And this'), ev({ type: 'note', message: 'n', state: 'waiting' }));
    expect(inOrder(w.text(), 'Do it', 'First idea', 'Second idea', 'Writing now', 'And this'), w.text()).toBe(true);
    const held = w.get('[data-waiting]');
    expect(held.text()).toContain('And this');
    expect(held.find('[data-waiting-mark]').attributes('title')).toBe('The agent has not read it yet');
    await tell(told(act('k4')), ev({ type: 'note', message: 'n', state: 'taken', moved: true }), told(thought('k5', 'Third idea')));
    expect(w.find('[data-waiting]').exists()).toBe(false);
    expect(inOrder(w.text(), 'Do it', 'First idea', 'Second idea', 'And this', 'Third idea'), w.text()).toBe(true);
  });
});

describe('thoughts', () => {
  it('a long one shows its beginning in the console and opens in place', async () => {
    const { session, w, tell } = start('console');
    await session.open('ws:c1');
    await tell(told(thought('k1', Array.from({ length: 20 }, (_, i) => 'line ' + String(i + 1)).join('\n'))));
    expect(w.text()).not.toContain('line 13');
    await w.get('[data-console-thought-more]').trigger('click');
    expect(w.text()).toContain('line 20');
    // it stays open when an answer takes it
    await tell(ev({ type: 'stream.stop', stream: 's', text: 'Done', message: 'm1' }));
    expect(w.get('[data-message-id="m1"]').text()).toContain('line 20');
  });

  it('of a long way the chat shows the last parts, the earlier ones are a line that opens', async () => {
    const { session, w, tell } = start('chat');
    await session.open('ws:c1');
    await tell(...[1, 2, 3, 4, 5].flatMap(i => [told(thought('t' + String(i), 'Idea ' + String(i))), told(act('a' + String(i)))]));
    expect(w.findAll('[data-chat-part]')).toHaveLength(3);
    expect(w.get('[data-chat-earlier]').text()).toContain('thoughts 2 · actions 2');
    await w.get('[data-chat-earlier]').trigger('click');
    expect(w.findAll('[data-chat-part]')).toHaveLength(5);
  });

  it('the panel shows the whole run, with what the chat was told since it was read', async () => {
    const { session, viewer, tell } = start('chat');
    session.calls.runSteps.mockResolvedValue({ chat: 'ws:c1', going: true, steps: [thought('k1', 'First idea'), act('k2', 'running')] });
    await session.open('ws:c1');
    await tell(told(thought('k1', 'First idea')), told(act('k2')), told(act('k3', 'running')));
    const panel = mount(ViewerPanel, { props: { viewer, session, mode: 'side' }, global, attachTo: document.body });
    viewer.open({ kind: 'run', chat: 'ws:c1', run: 7, focus: null });
    await flushPromises();
    expect(session.calls.runSteps).toHaveBeenCalledWith(7);
    expect(panel.get('[data-viewer-thought]').text()).toContain('First idea');
    expect(panel.findAll('[data-viewer-step]').map(s => s.attributes('data-state'))).toEqual(['done', 'running']);
    panel.unmount();
  });
});

// spec: brief/client-app.md#ход-субагента (main repository)
describe('the run of a subagent', () => {
  const parts = (state: string) => [{ run: 8, goal: 'Read the docs', state }, { run: null, goal: 'Sum up', state: 'waiting' }];
  const work = (id: string, state: Step['state'], p: ReturnType<typeof parts>) => ({ id, title: 'delegate_task', state, info: info({ tool: 'delegate_task', kind: 'delegate', target: '', fold: false, parts: p }) }) as Step;

  it('a part stands under its call and opens in the panel, in the chat too', async () => {
    const { session, viewer, w, tell } = start('chat');
    await session.open('ws:c1');
    await tell(told(work('d1', 'running', parts('running'))));
    const rows = w.findAll('[data-chat-work]');
    expect(rows.map(r => [r.attributes('data-chat-work'), r.attributes('disabled') !== undefined])).toEqual([['running', false], ['waiting', true]]);
    await rows[0]!.trigger('click');
    expect(viewer.target.value).toEqual({ kind: 'run', chat: 'ws:c1', run: 8, focus: null, title: 'Read the docs' });
    // its call may be over a message by now
    await tell(told(work('d1', 'done', parts('running'))), ev({ type: 'stream.stop', stream: 's', text: 'It works on', message: 'm1' }), ev({ type: 'step.parts', step: 'd1', parts: parts('done') }));
    expect(w.get('[data-message-id="m1"] [data-chat-work]').attributes('data-chat-work')).toBe('done');
  });

  it('Ctrl+O opens the one that works in the console, else folds as before', async () => {
    const { session, viewer, w, tell } = start('console');
    await session.open('ws:c1');
    await tell(told(work('d1', 'running', parts('running'))));
    expect(w.findAll('[data-console-part]').map(r => r.text())).toEqual(['⎿✻Read the docs· working', '⎿●Sum up· waiting']);
    await w.get('textarea').trigger('keydown', { code: 'KeyO', ctrlKey: true });
    expect(viewer.target.value).toMatchObject({ kind: 'run', run: 8 });
    viewer.close();
    await tell(ev({ type: 'step.parts', step: 'd1', parts: parts('done') }));
    await w.get('textarea').trigger('keydown', { code: 'KeyO', ctrlKey: true });
    expect(viewer.target.value).toBeNull();
  });

  it('the panel ends with the report', async () => {
    const { session, viewer } = start('chat');
    session.calls.runSteps.mockResolvedValue({ chat: 'ws:c1', going: false, steps: [act('k1'), { id: 'r', title: 'report', state: 'done', info: info({ tool: 'report', kind: 'report', target: '', text: 'All is **read**' }) }] } as never);
    const panel = mount(ViewerPanel, { props: { viewer, session, mode: 'side' }, global, attachTo: document.body });
    viewer.open({ kind: 'run', chat: 'ws:c1', run: 8, focus: null, title: 'Read the docs' });
    await flushPromises();
    expect(panel.get('[data-viewer-title]').text()).toBe('Read the docs');
    expect(panel.get('[data-viewer-report]').text()).toBe('ReportAll is read');
    expect(panel.findAll('[data-viewer-step]')).toHaveLength(1);
    panel.unmount();
  });
});
