import { mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { describe, expect, it } from 'vitest';
import { nextTick, ref } from 'vue';
import { titleWith, unreadAll, unreadOfProject, watchNotices, type Notice, type NoticeKind } from '../../src/app/notices.js';
import NoticeSettings from '../../src/components/NoticeSettings.vue';
import { createSettings, memoryStorage } from '../../src/settings/index.js';
import { eventReceived, own, type AgentState, type ClientState } from '../../src/state/index.js';
import { chat, fakeSession, message } from '../chat/fake-session.js';

type Event = Parameters<typeof eventReceived>[2];

/** The state of an agent with a chat, the notices told, and a clock moved by hand. */
function setup(wants: (kind: NoticeKind) => boolean = () => true) {
  const agent = ref<AgentState | null>(null);
  let s: ClientState = { order: ['main'], agents: { main: fakeSession({ chats: [chat('ws:c1', { title: 'Site' })] }).agent.value } } as unknown as ClientState;
  agent.value = own(s.agents, 'main')!;
  let at = 0;
  let seq = 0;
  const told: Notice[] = [];
  const stop = watchNotices(agent, n => told.push(n), () => ({ card: 'CARD', finished: 'DONE', file: 'FILE', agent: 'Mercurius' }), { wants, now: () => at });
  const send = async (e: object, seconds = 0): Promise<void> => {
    at += seconds * 1000;
    s = eventReceived(s, 'main', { chat: 'ws:c1', seq: ++seq, ...e } as Event, 'Mercurius');
    agent.value = own(s.agents, 'main')!;
    await nextTick();
  };
  return { told, stop, send };
}

// spec: brief/client-app.md#уведомления-и-отметки (main repository)
describe('what is told while the person is away', () => {
  it('tells an answer in one line, and a card by fixed words without its text', async () => {
    const { told, send } = setup();
    await send({ type: 'message', message: message('m1', { text: 'Done:\n\n  all   green ' + 'x'.repeat(300) }) });
    await send({ type: 'message', message: message('m2', { text: 'Run rm -rf with TOKEN?', buttons: [[{ text: 'Yes', data: 'y' }]] }) });
    expect(told.map(n => [n.kind, n.title, n.chat])).toEqual([['answer', 'Site', 'ws:c1'], ['card', 'Site', 'ws:c1']]);
    expect(told[0]!.body.startsWith('Done: all green x')).toBe(true);
    expect(told[0]!.body.length).toBe(200);
    expect(told[1]!.body).toBe('CARD');
  });

  it('tells the end of a turn only when it was long and told nothing itself', async () => {
    const { told, send } = setup();
    await send({ type: 'status', status: 'working' });
    await send({ type: 'status', status: 'idle' }, 29);
    expect(told).toEqual([]);
    await send({ type: 'status', status: 'working' });
    await send({ type: 'status', status: 'idle' }, 30);
    expect(told.map(n => n.kind)).toEqual(['turn']);
    await send({ type: 'status', status: 'working' });
    await send({ type: 'message', message: message('m1') });
    await send({ type: 'status', status: 'idle' }, 60);
    expect(told.map(n => n.kind)).toEqual(['turn', 'answer']);
  });

  it('keeps silent on the kinds switched off, on the own words of the member and on history', async () => {
    const { told, send, stop } = setup(kind => kind === 'people');
    await send({ type: 'message', message: message('m1') });
    await send({ type: 'message', message: message('m2', { author: 'person', member: 5, name: 'Ann' }) });
    await send({ type: 'message', message: message('m3', { at: '2026-12-22T10:00:00Z', author: 'person', member: 6, name: 'Bob' }) });
    expect(told).toEqual([]);
    await send({ type: 'message', message: message('m4', { author: 'person', member: 6, name: 'Bob', text: 'hi' }) });
    expect(told.map(n => [n.kind, n.title, n.body])).toEqual([['people', 'Bob · Site', 'hi']]);
    stop();
    await send({ type: 'message', message: message('m5', { author: 'person', member: 6, name: 'Bob' }) });
    expect(told).toHaveLength(1);
  });

  it('counts what is unread for the title and the icon', () => {
    const agent = fakeSession({ chats: [chat('ws:c1', { unread: 2 }), chat('ws:c2', { unread: 1 }), chat('ws:c3', { unread: 4, archived: true })] }).agent.value;
    expect(unreadAll(agent)).toBe(3);
    expect(unreadAll(null)).toBe(0);
    expect(titleWith(3, 'Mercurius')).toBe('(3) Mercurius');
    expect(titleWith(99, 'Mercurius')).toBe('(99+) Mercurius');
    expect(titleWith(0, 'Mercurius')).toBe('Mercurius');
  });

  it('counts the unread of the project chosen for the icon of the app', () => {
    const agent = fakeSession({ chats: [
      chat('ws:c1', { unread: 2 }), chat('ws:c2', { unread: 1, project: 8 }), chat('ws:c3', { unread: 5, project: 8 }),
      chat('ws:c4', { unread: 4, project: 8, archived: true }), chat('ws:c5', { unread: 7, project: 5 }),
    ] }).agent.value;
    expect(unreadOfProject(agent, 8)).toBe(6);
    expect(unreadOfProject(agent, null), 'without a project — the chats of none').toBe(2);
    expect(unreadOfProject(agent, 99)).toBe(0);
    expect(unreadOfProject(null, 8)).toBe(0);
  });

  it('offers a switch for each kind, the words of people off at first', async () => {
    const settings = createSettings(memoryStorage());
    const view = mount(NoticeSettings, { props: { settings }, global: { plugins: [ui] } });
    expect(view.findAll('[data-notice-kind]')).toHaveLength(4);
    expect([settings.state.noticeAnswer, settings.state.noticeCard, settings.state.noticeTurn, settings.state.noticePeople]).toEqual(['on', 'on', 'on', 'off']);
    await view.get('[data-notice-kind="people"] button').trigger('click');
    expect(settings.state.noticePeople).toBe('on');
  });
});
