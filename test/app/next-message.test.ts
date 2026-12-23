import { flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { effectScope, ref } from 'vue';
import { useNextMessage } from '../../src/app/next-message.js';
import { decodeChatSettings, decodeSuggestion } from '../../src/protocol/index.js';
import { chat, fakeSession } from '../chat/fake-session.js';

const tab = (over: object = {}) => new KeyboardEvent('keydown', { key: 'Tab', ...over });

function setup(kind: 'private' | 'shared' | 'place' = 'private') {
  const session = fakeSession({ chats: [chat('ws:c1', { kind }), chat('ws:c2')], features: ['suggest'] });
  const at = ref('ws:c1');
  const text = ref('');
  const status = ref('idle');
  const enabled = ref(true);
  const model = ref<string | null>(null);
  const next = effectScope().run(() => useNextMessage({ session, chat: () => at.value, text, status: () => status.value, enabled: () => enabled.value, model: () => model.value }))!;
  const turn = async (): Promise<void> => {
    status.value = 'working';
    await flushPromises();
    status.value = 'idle';
    await flushPromises();
  };
  return { session, at, text, status, enabled, model, next, turn };
}

// spec: brief/client-app.md#подсказка-следующего-сообщения (main repository)
describe('the suggestion of the next message', () => {
  it('comes after an answer and goes into the input by Tab, never sent', async () => {
    const s = setup();
    expect(s.next.key(tab())).toBe(false);
    await s.turn();
    expect(s.next.suggestion.value).toBe('Yes, go on');
    expect(s.next.key(tab({ shiftKey: true })), 'the focus goes back as ever').toBe(false);
    expect(s.next.key(tab())).toBe(true);
    expect(s.text.value).toBe('Yes, go on');
    expect(s.session.calls.send).not.toHaveBeenCalled();
  });

  it('is asked of the model chosen for it', async () => {
    const s = setup();
    s.model.value = 'nvidia:fast/one';
    await s.turn();
    expect(s.session.calls.suggest).toHaveBeenCalledWith('ws:c1', 'nvidia:fast/one');
  });

  it('waits for a person who looks away while the answer comes, and asks once they are back', async () => {
    const s = setup();
    const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await s.turn();
    expect(s.session.calls.suggest).not.toHaveBeenCalled();
    seen.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await flushPromises();
    expect(s.next.suggestion.value).toBe('Yes, go on');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(s.session.calls.suggest).toHaveBeenCalledTimes(1);
    seen.mockRestore();
  });

  it('is not asked for on the way back when a new turn began meanwhile', async () => {
    const s = setup();
    const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await s.turn();
    s.status.value = 'working';
    await flushPromises();
    seen.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await flushPromises();
    expect(s.session.calls.suggest).not.toHaveBeenCalled();
    seen.mockRestore();
  });

  it('hides behind a text and is back once the input is empty again, for Tab too', async () => {
    const s = setup();
    await s.turn();
    for (let i = 0; i < 2; i++) {
      expect(s.next.key(tab())).toBe(true);
      expect(s.text.value).toBe('Yes, go on');
      expect(s.next.suggestion.value).toBe('');
      expect(s.next.key(tab()), 'Tab with a text in the input is not its key').toBe(false);
      s.text.value = '';
      expect(s.next.suggestion.value).toBe('Yes, go on');
    }
    expect(s.session.calls.suggest).toHaveBeenCalledTimes(1);
  });

  it('is dropped by a message sent, a new turn and another chat', async () => {
    const s = setup();
    await s.turn();
    s.next.drop();
    expect(s.next.suggestion.value).toBe('');
    await s.turn();
    expect(s.next.suggestion.value).toBe('Yes, go on');
    s.status.value = 'working';
    await flushPromises();
    expect(s.next.suggestion.value).toBe('');
    s.status.value = 'idle';
    await flushPromises();
    expect(s.next.suggestion.value).toBe('Yes, go on');
    s.at.value = 'ws:c2';
    expect(s.next.suggestion.value).toBe('');
  });

  it('waits behind a text typed before it came, and is late after a message sent', async () => {
    const s = setup();
    let tell = (_: string): void => undefined;
    s.session.calls.suggest.mockImplementation(() => new Promise((done) => { tell = done; }));
    await s.turn();
    s.text.value = 'a';
    tell('Go on');
    await flushPromises();
    expect(s.next.suggestion.value).toBe('');
    s.text.value = '';
    expect(s.next.suggestion.value).toBe('Go on');
    await s.turn();
    s.next.drop();
    tell('late');
    await flushPromises();
    expect(s.next.suggestion.value).toBe('');
  });

  it('is asked for in a chat of several people and in a place of a messenger: the server knows whom the answer was for', async () => {
    for (const kind of ['shared', 'place'] as const) {
      const s = setup(kind);
      await s.turn();
      expect(s.next.suggestion.value).toBe('Yes, go on');
    }
  });

  it('is not asked for when off, or with a text in the input', async () => {
    const off = setup();
    off.enabled.value = false;
    await off.turn();
    const typed = setup();
    typed.text.value = 'half';
    await typed.turn();
    for (const s of [off, typed]) {
      expect(s.session.calls.suggest).not.toHaveBeenCalled();
    }
  });
});

describe('what the server tells of settings and suggestions', () => {
  it('leaves out a key of a wrong shape', () => {
    expect(decodeChatSettings({ settings: { spinnerVerbs: { mode: 'replace', verbs: ['A', 5, ''] }, prefersReducedMotion: 'yes', promptSuggestionEnabled: false } }))
      .toEqual({ spinnerVerbs: { mode: 'replace', verbs: ['A'] }, promptSuggestionEnabled: false });
    expect(decodeChatSettings({ settings: {} })).toEqual({});
    expect(decodeChatSettings([])).toBeNull();
  });

  it('takes one plain line only', () => {
    expect(decodeSuggestion({ text: null })).toEqual({ text: '' });
    expect(decodeSuggestion({ text: 'Go on' })).toEqual({ text: 'Go on' });
    expect(decodeSuggestion({ text: 'a\nb' })).toBeNull();
    expect(decodeSuggestion({ text: 'a\u202eb' })).toBeNull();
  });
});
