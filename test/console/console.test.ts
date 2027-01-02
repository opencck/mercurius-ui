import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import UPopover from '@nuxt/ui/components/Popover.vue';
import ui from '@nuxt/ui/vue-plugin';
import ModelList from '../../src/chat/ModelList.vue';
import ModelMenu from '../../src/chat/ModelMenu.vue';
import { afterEach, describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import { createDrafts } from '../../src/app/drafts.js';
import { createInputHistory } from '../../src/app/history.js';
import ConsolePane from '../../src/console/ConsolePane.vue';
import { withPane, preset } from '../../src/console/layout.js';
import { useLang } from '../../src/i18n.js';
import { chatsLoaded, eventReceived, noticeReceived } from '../../src/state/index.js';
import { memoryStorage } from '../../src/settings/index.js';
import { chat, fakeSession, message } from '../chat/fake-session.js';

const global = { plugins: [ui] };

afterEach(() => {
  useLang('en');
  document.body.innerHTML = '';
});

function pane(session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [] } }), over: Record<string, unknown> = {}) {
  const storage = memoryStorage();
  return mount(ConsolePane, {
    props: {
      session, chat: 'ws:c1', group: false, canWrite: true, buttons: false, openLink: () => undefined, resolveImage: () => null,
      drafts: createDrafts(storage), history: createInputHistory(storage), ...over,
    },
    global,
  });
}

describe('a console pane', () => {
  it('shows what was typed after a prompt and the steps of a turn as tool lines', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [message('m1', { author: 'person', member: 5, name: 'Ann', text: 'deploy' })] } });
    const ev = (seq: number, payload: object) => ({ chat: 'ws:c1', seq, ...payload }) as never;
    session.set(s => eventReceived(s, 'main', ev(1, { type: 'stream.start', stream: 's1', text: '' })));
    session.set(s => eventReceived(s, 'main', ev(2, { type: 'stream.step', stream: 's1', step: 't1', title: 'terminal(docker ps)', state: 'done' })));
    session.set(s => eventReceived(s, 'main', ev(3, { type: 'stream.stop', stream: 's1', text: 'All up.', message: 'm2' })));
    const view = pane(session);
    await flushPromises();
    const lines = view.findAll('[data-console-line]').map(l => l.text());
    expect(lines[0]).toMatch(/^›\s*deploy$/);
    expect(lines[1]).toMatch(/●\s*terminal\(docker ps\)/);
    expect(view.get('[data-console-step]').attributes('data-state')).toBe('done');
    expect(lines[1]).toContain('All up.');
  });

  it('is read only while its panel is in sight', () => {
    // spec: brief/client-app.md#уведомления-и-отметки (main repository)
    const session = fakeSession({ chats: [chat('ws:c1')], pages: {} });
    const told: ((e: { isVisible: boolean }) => void)[] = [];
    let gone = 0;
    const panel = { isVisible: false, onDidVisibilityChange: (cb: (e: { isVisible: boolean }) => void) => (told.push(cb), { dispose: () => { gone++; } }) };
    const view = pane(session, { panel });
    expect(session.calls.look.mock.calls, 'behind another tab from the start').toEqual([['ws:c1', false]]);
    told[0]!({ isVisible: true });
    expect(session.calls.look).toHaveBeenLastCalledWith('ws:c1', true);
    view.unmount();
    expect(gone).toBe(1);
  });

  it('folds finished steps and long output', async () => {
    const long = Array.from({ length: 90 }, (_, i) => 'line ' + String(i)).join('\n');
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [message('m1', { text: long })] } });
    for (let i = 0; i < 5; i++) {
      session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: i + 1, type: 'stream.step', stream: 's0', step: 't' + String(i), title: 'read(' + String(i) + ')', state: 'done' } as never));
    }
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: 9, type: 'stream.stop', stream: 's0', text: long, message: 'm1' } as never));
    const view = pane(session);
    await flushPromises();
    expect(view.get('[data-console-fold]').text()).toBe('▸5 steps done');
    expect(view.findAll('[data-console-step]')).toHaveLength(0);
    await view.get('textarea[data-console-input]').trigger('keydown', { key: 'o', code: 'KeyO', ctrlKey: true });
    expect(view.findAll('[data-console-step]'), 'Ctrl+O opens the last ones').toHaveLength(5);
    await view.get('[data-console-fold]').trigger('click');
    expect(view.findAll('[data-console-step]')).toHaveLength(0);
    expect(view.text()).not.toContain('line 89');
    await view.get('[data-console-more]').trigger('click');
    expect(view.text()).toContain('line 89');
  });

  // spec: brief/models.md#модель-чата (main repository)
  it('names the project once: the mark of the context stands for it, and another context is named alone', async () => {
    const projects = [{ id: 8, name: 'News', goal: '', status: 'active', access: 'own' }];
    const session = fakeSession({ chats: [chat('ws:c1', { project: 8 })], projects, pages: { 'ws:c1': [] }, features: ['info', 'context'] });
    const told = (id: string, project: number, title: string) => ({ project: 8, model: null, effort: null, usage: null, context: null, choice: null, conversationContext: { id, kind: 'project' as const, project, title } });
    session.calls.chatInfo.mockResolvedValue(told('project:8', 8, 'News'));
    const own = pane(session);
    await flushPromises();
    expect(own.get('[data-console-status]').classes(), 'as high as the line under a panel').toContain('m-pane-foot');
    expect(own.get('[data-console-status]').text()).not.toContain('News');
    expect(own.get('[data-context-select]').attributes('title')).toContain('News');

    session.calls.chatInfo.mockResolvedValue(told('project:5', 5, 'Cartoons'));
    const other = pane(session);
    await flushPromises();
    expect(other.get('[data-console-status]').text()).toContain('Cartoons');
    expect(other.get('[data-console-status]').text()).not.toContain('News');

    // a server that tells no context: the name of the project stays
    const old = pane(fakeSession({ chats: [chat('ws:c1', { project: 8 })], projects, pages: { 'ws:c1': [] }, features: ['info'] }));
    await flushPromises();
    expect(old.get('[data-console-status]').text()).toContain('News');
  });

  // spec: brief/client-app.md#сведения-для-шапки-чата (main repository) — a model chosen elsewhere is shown at once
  it('shows a model chosen elsewhere at once, and only the chat it was chosen for reads again', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [] }, features: ['info', 'model'] });
    const head = (model: string) => ({ project: null, model, effort: null, usage: null, context: null, choice: { model: null, effort: null } });
    session.calls.chatInfo.mockResolvedValue(head('a:main'));
    const view = pane(session);
    await flushPromises();
    expect(view.get('[data-console-model]').text()).toContain('a:main');
    const asked = session.calls.chatInfo.mock.calls.length;

    session.calls.chatInfo.mockResolvedValue(head('a:strong'));
    session.set(s => noticeReceived(s, 'main', { type: 'chat.choice', chat: 'ws:c9' }));
    await flushPromises();
    expect(session.calls.chatInfo.mock.calls.length, 'another chat').toBe(asked);
    session.set(s => noticeReceived(s, 'main', { type: 'chat.choice', chat: 'ws:c1' }));
    await flushPromises();
    expect(view.get('[data-console-model]').text()).toContain('a:strong');
  });

  it('reads the info again when the private chat is made shared: its context is the project of the place', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { project: 8 })], pages: { 'ws:c1': [] }, features: ['info', 'context'] });
    const base = { project: 8, model: null, effort: null, usage: null, context: null, choice: null };
    session.calls.chatInfo.mockResolvedValue({ ...base, conversationContext: { id: 'project:8', kind: 'project' as const, project: 8, title: 'News' } });
    const view = pane(session);
    await flushPromises();
    expect(view.find('[data-context-select]').exists()).toBe(true);
    session.calls.chatInfo.mockResolvedValue({ ...base, conversationContext: null });
    session.set(s => chatsLoaded(s, 'main', [chat('ws:c1', { project: 8, kind: 'shared' })]));
    await flushPromises();
    expect(view.find('[data-context-select]').exists()).toBe(false);
  });

  it('offers the model of the chat on its status line to who may choose it', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')], features: ['info', 'model'] });
    session.calls.chatInfo.mockResolvedValue({ project: null, model: 'a:main', effort: 'high', usage: null, context: null, choice: { model: null, effort: null } });
    const view = pane(session);
    await flushPromises();
    expect(view.get('[data-console-model] [data-model-menu]').text()).toBe('a:main (high)');
    expect(view.find('[data-console-model] [data-auto]').exists(), '"Auto" is a mark').toBe(true);

    session.calls.chatInfo.mockResolvedValue({ project: null, model: 'a:strong', effort: 'high', usage: null, context: null, choice: { model: 'a:strong', effort: null } });
    const menu = view.getComponent(ModelMenu);
    menu.getComponent(UPopover).vm.$emit('update:open', true);
    await flushPromises();
    menu.getComponent(ModelList).vm.$emit('model', 'a:strong');
    await flushPromises();
    expect(session.calls.setChatModel).toHaveBeenCalledWith('ws:c1', 'a:strong');
    expect(view.get('[data-console-model]').text()).toBe('a:strong (high)');
    expect(view.find('[data-console-model] [data-auto]').exists()).toBe(false);
    view.unmount();
  });

  it('shows the model, the fill of the context and the state on its status line', async () => {
    const view = pane();
    await flushPromises();
    expect(view.get('[data-console-model]').text()).toBe('model-x (high)');
    const meter = view.get('[data-console-context]');
    expect(meter.text()).toMatch(/^▮▮▮▮▮▮▯▯▯▯ 60% · /);
    expect(meter.attributes('title')).toBe(meter.attributes('aria-label'));
    expect(meter.attributes('title')).toContain('(60%)');
    expect(view.get('[data-console-context]').classes()).toContain('text-primary');
    expect(view.get('[data-console-state]').text()).toBe('● Idle');
  });

  // spec: brief/client-app.md#расход-беседы (main repository)
  it('shows the spend of the conversation, nothing at zero, and the spend of the day of an older agent', async () => {
    const base = { project: null, model: 'a:main', effort: null, usage: '$0.12', context: { used: 120_000, limit: 100_000 }, choice: null };
    const shown = async (info: object): Promise<VueWrapper> => {
      const session = fakeSession({ chats: [chat('ws:c1')], features: ['info'] });
      session.calls.chatInfo.mockResolvedValue({ ...base, ...info });
      const view = pane(session);
      await flushPromises();
      return view;
    };
    const usage = (view: VueWrapper) => view.get('[data-console-usage]');
    const now = await shown({ spend: { usd: 0.0385, unknown: 2 } });
    expect(usage(now).text()).toBe('$0.04');
    expect(usage(now).attributes('title')).toContain('without a known price: 2');
    expect(now.get('[data-console-context]').text()).toContain('▮▮▮▮▮▮▮▮▮▮ 100%');
    expect(now.get('[data-console-context]').attributes('title'), 'the real percent past the threshold').toContain('120 000 tokens. The conversation is compacted at 100 000 (120%)');
    expect(now.get('[data-console-context-numbers]').text()).toContain('120k/100k');
    expect(usage(await shown({ spend: { usd: 0.004, unknown: 0 } })).text()).toBe('<$0.01');
    for (const spend of [null, { usd: 0, unknown: 0 }]) {
      expect((await shown({ spend })).find('[data-console-usage]').exists()).toBe(false);
    }
    const older = await shown({});
    expect(usage(older).text()).toBe('$0.12');
    expect(usage(older).attributes('title')).toBe('Spend of the whole agent today');
  });

  it('sends on Enter, keeps it in the history and brings it back on the arrow up', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [] } });
    const view = pane(session);
    const input = view.get('textarea[data-console-input]');
    await input.setValue('uptime');
    await input.trigger('keydown', { key: 'Enter' });
    expect(session.calls.send).toHaveBeenCalledWith('ws:c1', 'uptime');
    expect((input.element as HTMLTextAreaElement).value).toBe('');
    await input.trigger('keydown', { key: 'ArrowUp' });
    expect((input.element as HTMLTextAreaElement).value).toBe('uptime');
    await input.trigger('keydown', { key: 'ArrowDown' });
    expect((input.element as HTMLTextAreaElement).value).toBe('');
    await input.setValue('half');
    await input.trigger('keydown', { key: 'с', code: 'KeyC', ctrlKey: true });
    expect((input.element as HTMLTextAreaElement).value).toBe('');
  });

  it('gives the suggested message back once the text put by Tab is deleted, and none after a message sent', async () => {
    // spec: brief/client-app.md#подсказка-следующего-сообщения (main repository)
    const session = fakeSession({ chats: [chat('ws:c1')], features: ['suggest'] });
    const view = pane(session);
    const input = view.get<HTMLTextAreaElement>('textarea[data-console-input]');
    const label = input.element.placeholder;
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: 1, type: 'status', status: 'working' }));
    await flushPromises();
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: 2, type: 'status', status: 'idle' }));
    await flushPromises();
    for (let i = 0; i < 2; i++) {
      expect(input.element.placeholder).toBe('Yes, go on');
      await input.trigger('keydown', { key: 'Tab' });
      expect(input.element.value).toBe('Yes, go on');
      await input.setValue('');
    }
    await input.setValue('/help');
    await input.trigger('keydown', { key: 'Enter' });
    await flushPromises();
    expect(input.element.value).toBe('');
    expect(input.element.placeholder).toBe(label);
  });

  it('takes files dropped on the pane and sends them with the text', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [] } });
    const view = pane(session);
    const files = [new File(['x'], 'log.txt', { type: 'text/plain' })];
    const dataTransfer = { types: ['Files'], files, dropEffect: 'none' };
    await view.trigger('dragenter', { dataTransfer });
    expect(view.find('[data-drop-zone]').exists()).toBe(true);
    await view.trigger('drop', { dataTransfer });
    expect(view.find('[data-drop-zone]').exists()).toBe(false);
    expect(view.get('[data-console-files]').text()).toContain('log.txt');
    const input = view.get('textarea[data-console-input]');
    await input.setValue('look');
    await input.trigger('keydown', { key: 'Enter' });
    await flushPromises();
    expect(session.calls.send).toHaveBeenCalledWith('ws:c1', 'look', { files: [expect.objectContaining({ name: 'log.txt' })] });
    expect(view.find('[data-console-files]').exists()).toBe(false);
  });

  it('takes no files where it cannot write', async () => {
    const view = pane(undefined, { canWrite: false });
    await view.trigger('dragenter', { dataTransfer: { types: ['Files'], files: [], dropEffect: 'none' } });
    expect(view.find('[data-drop-zone]').exists()).toBe(false);
  });

  it('takes what is typed after a click on the pane, without a click on its input', async () => {
    const { onWindowKey } = await import('../../src/app/type-focus.js');
    const storage = memoryStorage();
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [] } });
    const view = mount(ConsolePane, {
      props: { session, chat: 'ws:c1', group: false, canWrite: true, buttons: false, openLink: () => undefined, resolveImage: () => null, drafts: createDrafts(storage), history: createInputHistory(storage) },
      global, attachTo: document.body,
    });
    await view.get('[data-console-feed]').trigger('pointerdown');
    (document.activeElement as HTMLElement | null)?.blur();
    const e = new KeyboardEvent('keydown', { key: 'h', bubbles: true, cancelable: true });
    document.body.dispatchEvent(e);
    onWindowKey(e);
    await nextTick();
    const input = view.get('textarea[data-console-input]').element as HTMLTextAreaElement;
    expect(input.value).toBe('h');
    expect(document.activeElement).toBe(input);
    view.unmount();
  });

  it('opens its chat itself, so a console shown first has the history', () => {
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [] } });
    const view = pane(session);
    expect(session.calls.open).toHaveBeenCalledWith('ws:c1');
    view.unmount();
    expect(session.calls.close).toHaveBeenCalledWith('ws:c1');
  });

  // spec: brief/client-app.md#карточки-подтверждений-в-консоли (main repository)
  it('answers the card that waits by the number of a choice and Enter, and a message may begin with a digit', async () => {
    const card = message('m1', { text: 'Run it?', buttons: [[{ text: 'Allow', data: 'ap:1:a' }], [{ text: 'Deny', data: 'ap:1:d' }]] });
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [card] } });
    const view = pane(session, { buttons: true });
    await flushPromises();
    const input = view.get('textarea[data-console-input]');
    const value = (): string => (input.element as HTMLTextAreaElement).value;
    const key = (k: string) => input.trigger('keydown', { key: k });
    expect(view.findAll('[data-console-choice]').map(b => b.text())).toEqual(['[1] Allow', '[2] Deny']);

    await key('2');
    expect(session.calls.press, 'the number alone allows nothing').not.toHaveBeenCalled();
    expect(view.findAll('[data-console-choice]')[1]!.attributes('aria-pressed')).toBe('true');
    await key('Escape');
    expect(view.find('[data-console-confirm]').exists()).toBe(false);
    expect(session.calls.stopRun).not.toHaveBeenCalled();

    await key('2');
    await key(' ');
    expect(value(), 'it was the beginning of a message').toBe('2 ');
    await key('1');
    expect(view.find('[data-console-confirm]').exists(), 'the input is not empty').toBe(false);

    await input.setValue('');
    await key('1');
    await key('Enter');
    expect(session.calls.press).toHaveBeenCalledWith('ws:c1', 'm1', 'ap:1:a');
    expect(session.calls.send).not.toHaveBeenCalled();

    await key('1');
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: 9, type: 'edit', id: 'm1', text: 'Remove it?', buttons: [[{ text: 'Remove', data: 'ap:2:a' }], [{ text: 'Keep', data: 'ap:2:d' }]] }));
    await key('Enter');
    expect(session.calls.press, 'the mark was for the card as it was').toHaveBeenCalledTimes(1);
    view.unmount();

    const other = pane(session, { buttons: false });
    await flushPromises();
    expect(other.find('[data-console-card]').exists(), 'not a card of this member').toBe(false);
    await other.get('textarea[data-console-input]').trigger('keydown', { key: '1' });
    expect(other.find('[data-console-confirm]').exists()).toBe(false);
  });

  it('names another person before the sign of a request, and shows what a message answers, with no mark that it was edited', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { kind: 'shared' })], pages: { 'ws:c1': [
      message('m1', { text: 'The first answer', editedAt: '' }),
      message('m1a', { text: 'Straight after', replyTo: 'm1' }),
      message('m2', { author: 'person', member: 7, name: 'Bob', text: 'and then?', replyTo: 'm1', editedAt: '2026-12-16T10:00:00Z' }),
    ] } });
    const view = pane(session, { group: true });
    await flushPromises();
    expect(view.get('[data-console-request]').text().replace(/\s+/g, ' ')).toBe('Bob›and then?');
    expect(view.text(), 'the agent writes its messages further as it works: the mark would say nothing').not.toContain('edited');
    expect(view.findAll('[data-console-reply]').map(r => r.text()), 'an answer right under needs no words').toEqual(['↳The first answer']);
  });

  it('tells the time of the turn, and its tokens once there are some', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [] } });
    const told = { project: null, model: 'm', effort: null, usage: '$0.10', context: null, choice: null };
    session.calls.chatInfo.mockResolvedValue({ ...told, turn: { tokens: 0 } });
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: 5, type: 'status', status: 'working', since: new Date(Date.now() - 65_000).toISOString() }));
    const view = pane(session, {});
    await flushPromises();
    expect(view.get('[data-console-turn]').text()).toMatch(/\(1m 0\ds · Esc — stop\)/);
    view.unmount();

    session.calls.chatInfo.mockResolvedValue({ ...told, turn: { tokens: 12_345 } });
    const next = pane(session, {});
    await flushPromises();
    expect(next.get('[data-console-turn]').text(), 'an older agent tells one number').toContain('12 345 tokens');
    next.unmount();
  });

  it('tells the step of the turn, what the models wrote and what it took, in a place of a messenger too', async () => {
    const id = 'telegram:-1#7';
    const session = fakeSession({ chats: [chat(id, { kind: 'place', messenger: 'telegram', project: 2 })], pages: { [id]: [] } });
    session.calls.chatInfo.mockResolvedValue({ project: 2, model: 'm', effort: null, usage: '$0.10', context: null, choice: null, turn: { tokens: 559_131, written: 21_480, steps: 14 } });
    session.set(s => eventReceived(s, 'main', { chat: id, seq: 5, type: 'status', status: 'working', since: new Date(Date.now() - 65_000).toISOString() }));
    const view = pane(session, { chat: id, canWrite: false });
    await flushPromises();
    expect(view.get('[data-console-turn]').text()).toMatch(/\(1m 0\ds · step 14 · ↓ 21\.4k tokens · spent 559k\)/);
    expect(view.get('[data-console-turn] [title]').attributes('title')).toContain('21 480');
    view.unmount();
  });

  // spec: brief/client-app.md#отзыв-сообщения (main repository)
  it('marks a message that waits, takes it into the input on the up arrow and puts it back on Esc', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')], features: ['withdraw'], pages: { 'ws:c1': [message('m1', { author: 'person', member: 5, name: 'Ann', text: 'and the tests' })] } });
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: 1, type: 'status', status: 'working' }));
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: 2, type: 'note', message: 'm1', state: 'waiting' }));
    session.calls.withdraw.mockResolvedValue([{ message: 'm1', text: 'and the tests', replyTo: null, quote: null, files: [], lost: [] }]);
    const view = pane(session);
    await flushPromises();
    expect(view.text(), 'no line and no mark take room').not.toMatch(/wait/i);
    const input = view.get<HTMLTextAreaElement>('textarea[data-console-input]');
    await input.trigger('keydown', { key: 'ArrowUp' });
    await flushPromises();
    expect(input.element.value).toBe('and the tests');
    await input.trigger('keydown', { key: 'Escape' });
    await flushPromises();
    expect(session.calls.stopRun, 'the first Esc is of the message').not.toHaveBeenCalled();
    expect(session.calls.send).toHaveBeenCalledWith('ws:c1', 'and the tests', {});
    expect(input.element.value).toBe('');
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: 3, type: 'note', message: 'm1', state: 'taken', moved: true }));
    await flushPromises();
    await input.trigger('keydown', { key: 'ArrowUp' });
    await flushPromises();
    expect(session.calls.withdraw, 'the agent has it: nothing to take back').toHaveBeenCalledTimes(1);
  });

  it('stops a running turn on Esc', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [] } });
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: 1, type: 'status', status: 'working' }));
    const view = pane(session);
    await view.get('textarea[data-console-input]').trigger('keydown', { key: 'Escape' });
    expect(session.calls.stopRun).toHaveBeenCalledWith('ws:c1');
  });

  it('shows that the agent works in a place of a messenger, and leaves stopping it to the messenger', async () => {
    const id = 'telegram:-1#7';
    const session = fakeSession({ chats: [chat(id, { kind: 'place', messenger: 'telegram', project: 2 })], pages: { [id]: [] } });
    session.set(s => eventReceived(s, 'main', { chat: id, seq: 1, type: 'status', status: 'working' }));
    const view = pane(session, { chat: id });
    await flushPromises();
    expect(view.get('[data-console-turn]').text()).toContain('working');
    expect(view.get('[data-console-turn]').text()).not.toContain('Esc');
    await view.get('textarea[data-console-input]').trigger('keydown', { key: 'Escape' });
    expect(session.calls.stopRun).not.toHaveBeenCalled();
  });
});

describe('a new console in the layout', () => {
  it('takes a place beside the others', () => {
    const one = preset('one', ['a']);
    const two = withPane(one, 'b');
    expect(two.panes.map(p => p.chat)).toEqual(['a', 'b']);
    expect(two.tree.root.type === 'branch' && two.tree.root.children.map(c => c.size)).toEqual([500, 500]);
    expect(withPane(preset('one', []), 'x').panes.map(p => p.chat)).toEqual(['x']);
  });
});
