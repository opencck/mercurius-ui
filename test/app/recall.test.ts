import { flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { effectScope, ref } from 'vue';
import { useAttachments, type Attachments } from '../../src/app/attachments.js';
import { createDrafts } from '../../src/app/drafts.js';
import { useRecall } from '../../src/app/recall.js';
import { eventReceived, sendStarted } from '../../src/state/index.js';
import { memoryStorage } from '../../src/settings/index.js';
import { chat, fakeSession, message, type Fake } from '../chat/fake-session.js';

// spec: brief/client-app.md#отзыв-сообщения (main repository)
const said = (id: string, text: string, member = 5) => message(id, { author: 'person', member, name: 'Ann', text });

function open(session: Fake, typed = '') {
  const text = ref(typed);
  const attachments: Attachments = useAttachments({ canAttach: () => true, max: () => 10 });
  const working = ref(true);
  const recall = effectScope().run(() => useRecall({ session, chat: () => 'ws:c1', text, attachments, drafts: createDrafts(memoryStorage()), group: () => true, enabled: () => true, working: () => working.value }))!;
  return { text, attachments, recall, working };
}
function waiting(...ids: string[]): Fake {
  const session = fakeSession({ chats: [chat('ws:c1')], features: ['withdraw'], pages: { 'ws:c1': [said('m1', 'first'), said('m2', 'second'), said('m3', 'of Bob', 7)] } });
  ids.forEach((id, i) => session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: i + 1, type: 'note', message: id, state: 'waiting' })));
  return session;
}
const back = (id: string, text: string, over = {}) => ({ message: id, text, replyTo: null, quote: null, files: [], lost: [], ...over });

describe('messages that wait, taken back', () => {
  it('puts all the own ones into the input as one text over what was typed', async () => {
    const session = waiting('m1', 'm2', 'm3');
    session.calls.withdraw.mockResolvedValue([back('m1', 'first'), back('m2', 'second', { files: [{ file: 'u9', name: 'a.txt', mime: 'text/plain', size: 4, kind: 'document' }] })]);
    const o = open(session, 'typed');
    expect(o.recall.count.value, 'the one of another person is not counted').toBe(2);
    await o.recall.edit();
    expect(session.calls.withdraw).toHaveBeenCalledWith('ws:c1', ['m1', 'm2']);
    expect(o.text.value).toBe('first\n\nsecond\n\ntyped');
    expect(o.attachments.files.value.map(f => [f.name, f.uploaded])).toEqual([['a.txt', 'u9']]);
    expect(o.recall.editing.value).toBe(true);
  });

  it('leaves the input as it is when the agent has them already, and says so', async () => {
    const session = waiting('m1');
    session.calls.withdraw.mockResolvedValue([]);
    const o = open(session, 'typed');
    await o.recall.edit();
    expect(o.text.value).toBe('typed');
    expect(o.recall.editing.value).toBe(false);
    expect(o.recall.notice.value).toBe('Already with the agent');
    o.text.value = 'typed on';
    expect(o.recall.notice.value).toBe('');
  });

  it('puts them back one by one on Esc while the turn goes on', async () => {
    const session = waiting('m1', 'm2');
    session.calls.withdraw.mockResolvedValue([back('m1', 'first', { replyTo: 'm0', quote: 'piece' }), back('m2', 'second')]);
    const o = open(session, 'typed');
    await o.recall.edit();
    expect(o.recall.reply()).toEqual({ replyTo: 'm0', quote: 'piece' });
    expect(await o.recall.restore()).toBe(true);
    expect(session.calls.send.mock.calls).toEqual([['ws:c1', 'first', { replyTo: 'm0', quote: 'piece' }], ['ws:c1', 'second', {}]]);
    expect(o.text.value).toBe('typed');
    expect(o.recall.reply()).toEqual({});
  });

  it('starts no turn on Esc when the turn is over', async () => {
    const session = waiting('m1');
    session.calls.withdraw.mockResolvedValue([back('m1', 'first')]);
    const o = open(session);
    await o.recall.edit();
    o.working.value = false;
    expect(await o.recall.restore()).toBe(false);
    expect(session.calls.send).not.toHaveBeenCalled();
    expect(o.text.value, 'the words are kept').toBe('first');
  });

  it('forgets what was taken back once the input is empty', async () => {
    const session = waiting('m1');
    session.calls.withdraw.mockResolvedValue([back('m1', 'first', { replyTo: 'm0' })]);
    const o = open(session);
    await o.recall.edit();
    o.text.value = '';
    expect(o.recall.editing.value).toBe(false);
    expect(o.recall.reply()).toEqual({});
  });

  it('takes back without editing, and names the files that are gone', async () => {
    const session = waiting('m1');
    session.calls.withdraw.mockResolvedValue([back('m1', 'first', { lost: ['old.pdf'] })]);
    const o = open(session, 'typed');
    await o.recall.discard();
    expect(o.text.value).toBe('typed');
    expect(o.recall.editing.value).toBe(false);

    const again = waiting('m1');
    again.calls.withdraw.mockResolvedValue([back('m1', 'first', { lost: ['old.pdf'] })]);
    const p = open(again);
    await p.recall.edit();
    expect(p.recall.notice.value).toContain('old.pdf');
  });

  it('takes a message of the queue of the device without asking the agent', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')], features: ['withdraw'], pages: { 'ws:c1': [] } });
    session.set(s => sendStarted({ ...s, agents: { ...s.agents, main: { ...s.agents.main!, connection: 'offline' } } }, 'main', { chat: 'ws:c1', text: 'later', clientId: 'c1' }));
    session.calls.unqueue.mockReturnValue([{ text: 'later', replyTo: null, quote: null }]);
    const o = open(session);
    expect(o.recall.count.value).toBe(1);
    await o.recall.edit();
    expect(session.calls.withdraw).not.toHaveBeenCalled();
    expect(o.text.value).toBe('later');
  });

  it('is the up arrow on the first line, only when something waits', async () => {
    const session = waiting('m1');
    session.calls.withdraw.mockResolvedValue([back('m1', 'first')]);
    const o = open(session, 'a\nb');
    const area = document.createElement('textarea');
    area.value = 'a\nb';
    const key = (init: KeyboardEventInit) => {
      const e = new KeyboardEvent('keydown', init);
      Object.defineProperty(e, 'target', { value: area });
      return e;
    };
    area.setSelectionRange(3, 3);
    expect(o.recall.key(key({ key: 'ArrowUp' })), 'the second line').toBe(false);
    area.setSelectionRange(1, 1);
    expect(o.recall.key(key({ key: 'ArrowUp', shiftKey: true })), 'a selection').toBe(false);
    expect(o.recall.key(key({ key: 'ArrowUp' }))).toBe(true);
    await flushPromises();
    expect(o.text.value).toBe('first\n\na\nb');
    const none = open(fakeSession({ chats: [chat('ws:c1')], features: ['withdraw'], pages: { 'ws:c1': [said('m1', 'x')] } }));
    expect(none.recall.key(key({ key: 'ArrowUp' }))).toBe(false);
    expect(vi.isMockFunction(session.calls.withdraw)).toBe(true);
  });
});
