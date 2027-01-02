import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DaemonsList from '../../src/daemons/DaemonsList.vue';
import { useLang } from '../../src/i18n.js';
import PanelView from '../../src/panes/PanelView.vue';
import { isPanel, paneContextOf, paneKindOf, paneOf } from '../../src/panes/panes.js';
import { decodeDaemons, decodeNotice, type DaemonRow } from '../../src/protocol/index.js';
import { helloReceived, noticeReceived } from '../../src/state/index.js';
import { fakeSession } from '../chat/fake-session.js';

const global = { plugins: [ui] };

afterEach(() => {
  document.body.innerHTML = '';
});

const row = (over: Partial<DaemonRow> = {}): DaemonRow => ({
  id: 3, name: 'replies', command: 'node scripts/replies.js', state: 'running', autostart: true, restart: 'always', failures: 0,
  ports: [47000, 47001], note: '', secrets: ['HH_TOKEN'], actions: ['stop', 'restart', 'delete'], ...over,
});

// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
describe('the daemons of the app', () => {
  it('reads only what is of its shape', () => {
    const got = decodeDaemons({ context: 'member:5', items: [{ ...row(), actions: ['stop', 'rm -rf'], ports: [47000, 'x', 70000] }, { id: 'x' }] })!;
    expect(got.items).toHaveLength(1);
    expect(got.items[0]!.actions).toEqual(['stop']);
    expect(got.items[0]!.ports).toEqual([47000]);
    expect(decodeDaemons({ context: '../x', items: [] })).toBeNull();
  });

  it('keeps panels of the console apart from chats', () => {
    expect(paneKindOf('daemons:project:3')).toBe('daemons');
    expect(paneKindOf('mcp:member:5')).toBe('mcp');
    expect(paneKindOf('skills:global')).toBe('skills');
    expect(paneKindOf('ws:p5')).toBeNull();
    expect(isPanel('mcp:evil')).toBe(false);
    expect(paneContextOf(paneOf('daemons', 'project:3'))).toBe('project:3');
  });

  // spec: brief/client-app.md#группы-возможностей (main repository)
  it('says that the service is off, and shows the list when it is back', async () => {
    expect(decodeNotice('agent.changed', {})).toEqual({ type: 'agent.changed' });
    const session = fakeSession({ chats: [], features: ['jobs'] });
    const view = mount(PanelView, { props: { session, chat: 'daemons:project:3' }, global, attachTo: document.body });
    await flushPromises();
    expect(view.find('[data-panel-off]').exists()).toBe(true);
    expect(session.calls.daemons).not.toHaveBeenCalled();
    const a = session.agent.value;
    session.state.value = helloReceived(session.state.value, session.state.value.current!, { protocol: 1, epoch: 'e', member: a.member!, messengers: [], limits: a.limits!, rights: a.rights, features: ['daemons'], manage: [] });
    await flushPromises();
    expect(view.find('[data-panel-off]').exists()).toBe(false);
    expect(session.calls.daemons).toHaveBeenCalled();
  });

  // spec: brief/client-app.md#события-панелей (main repository)
  it('reads itself again when the server tells its context changed, and only its context', async () => {
    expect(decodeNotice('daemons.changed', { context: 'project:3' })).toEqual({ type: 'panel.changed', kind: 'daemons', context: 'project:3' });
    expect(decodeNotice('browser.tabs.changed', { context: 'member:5' })).toEqual({ type: 'panel.changed', kind: 'browser', context: 'member:5' });
    expect(decodeNotice('daemons.changed', { context: '../x' })).toBeNull();
    expect(decodeNotice('constructor', { context: 'global' })).toBeNull();
    const session = fakeSession({ chats: [] });
    mount(DaemonsList, { props: { session, context: 'project:3' }, global, attachTo: document.body });
    await flushPromises();
    const before = session.calls.daemons.mock.calls.length;
    const id = session.state.value.current!;
    session.state.value = noticeReceived(session.state.value, id, { type: 'panel.changed', kind: 'daemons', context: 'project:4' });
    await flushPromises();
    expect(session.calls.daemons.mock.calls.length).toBe(before);
    session.state.value = noticeReceived(session.state.value, id, { type: 'panel.changed', kind: 'daemons', context: 'project:3' });
    await flushPromises();
    expect(session.calls.daemons.mock.calls.length).toBe(before + 1);
  });

  it('shows the daemons with their state, ports and log, and acts by the rights the server gave', async () => {
    const session = fakeSession({ chats: [] });
    session.calls.daemons.mockResolvedValue({ context: 'project:3', items: [row(), row({ id: 4, name: 'queue', state: 'failed', note: 'exit code 1 three times', ports: [], actions: ['start', 'delete'] })] });
    session.calls.daemonLog.mockResolvedValue('replied to 2 vacancies\n');
    const w = mount(DaemonsList, { props: { session, context: 'project:3' }, global, attachTo: document.body });
    await flushPromises();
    expect(w.get('[data-daemon="3"] [data-daemon-state]').attributes('data-daemon-state')).toBe('running');
    expect(w.get('[data-daemon="3"] [data-daemon-ports]').text()).toContain('47000, 47001');
    expect(w.get('[data-daemon="4"]').text()).toContain('exit code 1 three times');

    await w.get('[data-daemon="3"] [data-daemon-log-toggle="3"]').trigger('click');
    await flushPromises();
    expect(w.get('[data-daemon-log="3"]').text()).toContain('replied to 2 vacancies');

    await w.get('[data-daemon="3"] [data-daemon-act="stop"]').trigger('click');
    await flushPromises();
    expect(session.calls.daemonAct).toHaveBeenCalledWith(3, 'stop');

    await w.get('[data-daemon="4"] [data-daemon-act="delete"]').trigger('click');
    await flushPromises();
    expect(session.calls.daemonAct).not.toHaveBeenCalledWith(4, 'delete');
    await w.get('[data-daemon="4"] [data-daemon-act="delete"]').trigger('click');
    await flushPromises();
    expect(session.calls.daemonAct).toHaveBeenCalledWith(4, 'delete');
    w.unmount();
  });
});

// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
describe('the subagents of the app', () => {
  it('lists delegations with their parts and stops or steers a part', async () => {
    const { default: SubagentsList } = await import('../../src/subagents/SubagentsList.vue');
    const { decodeSubagents } = await import('../../src/protocol/index.js');
    expect(decodeSubagents({ context: 'evil', items: [] })).toBeNull();
    const session = fakeSession({ chats: [] });
    session.calls.subagents.mockResolvedValue({ context: 'project:3', items: [{
      key: '12', turn: false, id: 12, status: 'running', stopping: false, secondsLeft: 840, report: '', actions: ['stop'],
      parts: [{ position: 1, goal: 'Найти вакансии', state: 'running', summary: '', tokens: 0, actions: ['stop_part', 'steer'], run: 8 }],
    }] });
    const w = mount(SubagentsList, { props: { session, context: 'project:3', opens: true }, global, attachTo: document.body });
    await flushPromises();
    expect(w.get('[data-subagent="12:1"]').text()).toContain('Найти вакансии');
    // spec: brief/client-app.md#ход-субагента
    await w.get('[data-subagent-open]').trigger('click');
    expect(w.emitted('run')).toEqual([[{ run: 8, goal: 'Найти вакансии' }]]);
    await w.get('[data-subagent="12:1"] [data-subagent-act="steer"]').trigger('click');
    await flushPromises();
    await w.get('[data-subagent-word]').setValue('только удалёнка');
    await w.get('form').trigger('submit');
    await flushPromises();
    expect(session.calls.subagentAct).toHaveBeenCalledWith(12, 'steer', 1, 'только удалёнка');
    await w.get('[data-delegation-act="stop"]').trigger('click');
    await flushPromises();
    expect(session.calls.subagentAct).toHaveBeenCalledWith(12, 'stop', 0, '');
    w.unmount();
  });
  it('tells the subagents a turn waits for from the background ones, in the language of the app', async () => {
    useLang('ru');
    const { default: SubagentsList } = await import('../../src/subagents/SubagentsList.vue');
    const { decodeSubagents } = await import('../../src/protocol/index.js');
    const part = (state: string): object => ({ position: 1, goal: 'x', state, summary: '', tokens: 0, actions: [], run: 8 });
    const row = { status: 'running', stopping: false, secondsLeft: 0, report: '', actions: [] };
    const got = decodeSubagents({ context: 'member:1', items: [
      { ...row, id: 0, key: 'k1', parts: [part('running'), { ...part('waiting'), position: 2 }] }, { ...row, id: 0, key: 'k2', status: 'done', parts: [part('limit')] },
      { ...row, id: 12, secondsLeft: 840, parts: [part('running')] }, { ...row, id: 0, parts: [] },
    ] })!;
    expect(got.items.map(i => i.key)).toEqual(['k1', 'k2', '12']);
    const session = fakeSession({ chats: [] });
    session.calls.subagents.mockResolvedValue(got);
    const w = mount(SubagentsList, { props: { session, context: 'member:1', opens: true }, global, attachTo: document.body });
    await flushPromises();
    expect(w.findAll('[data-delegation-kind]').map(d => d.attributes('data-delegation-kind'))).toEqual(['turn', 'turn', 'background']);
    expect(w.get('[data-delegation="k1"]').text()).not.toContain('#');
    expect(w.get('[data-delegation="k1"]').text()).toContain('Внутри ответа');
    for (const d of w.findAll('[data-delegation-status]')) {
      expect(d.find('[data-delegation-icon]').classes().includes('animate-spin'), 'what moves still works').toBe(d.attributes('data-delegation-status') === 'running');
    }
    for (const word of ['running', 'waiting', 'limit', ' min']) {
      expect(w.text()).not.toContain(word);
    }
    w.unmount();
    useLang('en');
  });
});

// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
describe('the browser tabs of the app', () => {
  it('lists the tabs of the profile of a context and closes one', async () => {
    const { default: BrowserTabsList } = await import('../../src/browser/BrowserTabsList.vue');
    const { decodeBrowserTabs } = await import('../../src/protocol/index.js');
    expect(decodeBrowserTabs({ context: 'x', items: [] })).toBeNull();
    const session = fakeSession({ chats: [] });
    session.calls.browserTabs.mockResolvedValue({ context: 'project:3', note: '', items: [
      { who: '', profile: 'main', watch: false, steps: [], id: 't2', name: 'login', holder: 'job:15', handoff: true, idleMinutes: 40, url: 'https://hh.ru/account/login', title: 'Вход', actions: ['close', 'release'] },
    ] });
    const w = mount(BrowserTabsList, { props: { session, context: 'project:3' }, global, attachTo: document.body });
    await flushPromises();
    expect(w.find('[data-browser-tab="t2"] [data-browser-tab-handoff]').exists()).toBe(true);
    await w.get('[data-browser-tab="t2"] [data-browser-tab-act="close"]').trigger('click');
    await flushPromises();
    expect(session.calls.browserTabAct).toHaveBeenCalledWith('project:3', 't2', 'close');
    expect(session.calls.browserShot).not.toHaveBeenCalled();
    w.unmount();
  });
  // spec: brief/internet.md#просмотр-вкладки (main repository)
  it('shows how a tab looks and watches it live till one goes back', async () => {
    vi.useFakeTimers();
    const { default: BrowserTabsList } = await import('../../src/browser/BrowserTabsList.vue');
    const { decodeBrowserShot, decodeBrowserTabs } = await import('../../src/protocol/index.js');
    expect([decodeBrowserShot({ jpeg: '"><script>', url: 'x' }), decodeBrowserShot(null)]).toEqual([{ jpeg: null, url: 'x' }, null]);
    const got = decodeBrowserTabs({ context: 'member:1', note: '', items: [{
      id: 'a1', name: 'main', profile: 'shop', holder: 'chat:7', who: 'Билеты', watch: true, handoff: false, idleMinutes: 0, url: 'https://ya.ru/x', title: '', actions: ['close'],
      steps: [{ op: 'navigate', ago: 9, host: 'ya.ru', state: 'done' }, { op: 'click', ago: 1, host: 'ya.ru', state: 'running' }, { op: 'BAD' }],
    }] })!;
    expect(got.items[0]!.steps).toHaveLength(2);
    const session = fakeSession({ chats: [] });
    session.calls.browserTabs.mockResolvedValue(got);
    const w = mount(BrowserTabsList, { props: { session, context: 'member:1' }, global, attachTo: document.body });
    await flushPromises();
    expect(session.calls.browserShot).toHaveBeenLastCalledWith('member:1', 'shop', 'a1', true);
    expect(w.get('[data-browser-tab-working]').text()).toBe('Click');
    expect(w.text()).toContain('«Билеты»');
    await w.get('[data-browser-open]').trigger('click');
    await flushPromises();
    expect(session.calls.browserShot).toHaveBeenLastCalledWith('member:1', 'shop', 'a1', false);
    expect(w.get('[data-tab-live] img').attributes('src')).toBe('data:image/jpeg;base64,/9j/4AAQ');
    expect(w.findAll('[data-browser-steps] li')).toHaveLength(2);
    const asked = session.calls.browserShot.mock.calls.length;
    await vi.advanceTimersByTimeAsync(4100);
    expect(session.calls.browserShot.mock.calls.length).toBe(asked + 2);
    await w.get('[data-browser-back]').trigger('click');
    await vi.advanceTimersByTimeAsync(100);
    const after = session.calls.browserShot.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(session.calls.browserShot.mock.calls.length).toBe(after);
    w.unmount();
    vi.useRealTimers();
  });
});
