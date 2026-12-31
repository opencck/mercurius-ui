import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it } from 'vitest';
import DaemonsList from '../../src/daemons/DaemonsList.vue';
import { isPanel, paneContextOf, paneKindOf, paneOf } from '../../src/panes/panes.js';
import { decodeDaemons, decodeNotice, type DaemonRow } from '../../src/protocol/index.js';
import { noticeReceived } from '../../src/state/index.js';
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
      id: 12, status: 'running', stopping: false, secondsLeft: 840, report: '', actions: ['stop'],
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
});

// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
describe('the browser tabs of the app', () => {
  it('lists the tabs of the profile of a context and closes one', async () => {
    const { default: BrowserTabsList } = await import('../../src/browser/BrowserTabsList.vue');
    const { decodeBrowserTabs } = await import('../../src/protocol/index.js');
    expect(decodeBrowserTabs({ context: 'x', items: [] })).toBeNull();
    const session = fakeSession({ chats: [] });
    session.calls.browserTabs.mockResolvedValue({ context: 'project:3', note: '', items: [
      { id: 't2', name: 'login', holder: 'job:15', handoff: true, idleMinutes: 40, url: 'https://hh.ru/account/login', title: 'Вход', actions: ['close', 'release'] },
    ] });
    const w = mount(BrowserTabsList, { props: { session, context: 'project:3' }, global, attachTo: document.body });
    await flushPromises();
    expect(w.find('[data-browser-tab="t2"] [data-browser-tab-handoff]').exists()).toBe(true);
    await w.get('[data-browser-tab="t2"] [data-browser-tab-act="close"]').trigger('click');
    await flushPromises();
    expect(session.calls.browserTabAct).toHaveBeenCalledWith('project:3', 't2', 'close');
    w.unmount();
  });
});
