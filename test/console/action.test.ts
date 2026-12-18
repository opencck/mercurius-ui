import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { menuFor } from '../../src/app/context-menu.js';
import { createDrafts } from '../../src/app/drafts.js';
import { createInputHistory } from '../../src/app/history.js';
import ChatComposer from '../../src/chat/ChatComposer.vue';
import ConsolePane from '../../src/console/ConsolePane.vue';
import { createSettings, memoryStorage, SETTINGS } from '../../src/settings/index.js';
import { chat, fakeSession } from '../chat/fake-session.js';

const env = { edit: null, openLink: null, copyText: () => undefined };

class FakeRecorder {
  static isTypeSupported = (t: string): boolean => t === 'audio/webm;codecs=opus';
  state = 'inactive';
  mimeType: string;
  private listeners: Record<string, ((e: { data: Blob }) => void)[]> = {};
  constructor(_s: MediaStream, o?: { mimeType?: string }) {
    this.mimeType = o?.mimeType ?? '';
  }
  start(): void {
    this.state = 'recording';
  }
  stop(): void {
    this.state = 'inactive';
    for (const fn of this.listeners['dataavailable'] ?? []) {
      fn({ data: new Blob(['x'], { type: 'audio/webm' }) });
    }
    for (const fn of this.listeners['stop'] ?? []) {
      fn({ data: new Blob() });
    }
  }
  addEventListener(type: string, fn: (e: { data: Blob }) => void): void {
    (this.listeners[type] ??= []).push(fn);
  }
}

function microphone(): void {
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia: () => Promise.resolve({ getTracks: () => [] }) } });
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

function consolePane(features: string[], stored: Record<string, string> = {}) {
  const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [] }, features, canAttach: true });
  const storage = memoryStorage();
  const settings = createSettings(memoryStorage(stored));
  const w = mount(ConsolePane, {
    props: { session, chat: 'ws:c1', group: false, canWrite: true, buttons: false, openLink: () => undefined, resolveImage: () => null, drafts: createDrafts(storage), history: createInputHistory(storage) },
    global: { plugins: [ui], provide: { [SETTINGS as symbol]: settings } },
    attachTo: document.body,
  });
  return { session, settings, w };
}

describe('the action button of a console', () => {
  it('offers a live conversation, a voice message, a file and the camera — what the agent and the device have', async () => {
    microphone();
    const { w } = consolePane(['voice', 'conversation']);
    await flushPromises();
    const labels = menuFor(w.get('[data-action-button] button').element, null, env)[0]!.map(i => i.icon);
    expect(labels).toEqual(['i-lucide-audio-waveform', 'i-lucide-mic', 'i-lucide-paperclip', 'i-lucide-camera']);
    expect(w.get('[data-action-button]').attributes('data-action')).toBe('talk');
  });

  it('remembers the action chosen in the menu on the device', async () => {
    microphone();
    const { w, settings } = consolePane(['voice', 'conversation']);
    await flushPromises();
    menuFor(w.get('[data-action-button] button').element, null, env)[0]![2]!.run();
    await flushPromises();
    expect(settings.state.consoleAction).toBe('file');
    expect(w.find('[data-attach]').exists()).toBe(true);
  });

  it('records a voice message in place of the input and sends it', async () => {
    microphone();
    const { w, session } = consolePane(['voice'], { 'mercurius.consoleAction': 'voice' });
    await flushPromises();
    await w.get('[data-voice-record]').trigger('click');
    await flushPromises();
    expect(w.find('[data-recording]').exists()).toBe(true);
    expect(w.find('[data-console-input]').exists()).toBe(false);
    await w.get('[data-voice-send]').trigger('click');
    await flushPromises();
    const [to, text, opts] = session.calls.send.mock.calls[0]!;
    expect([to, text]).toEqual(['ws:c1', '']);
    expect((opts as { files: { voice: { duration: number } }[] }).files[0]!.voice).toBeDefined();
    expect(w.find('[data-console-input]').exists()).toBe(true);
  });
});

describe('the action button of the chat input', () => {
  it('is one button for a voice message and a live conversation', async () => {
    microphone();
    const session = fakeSession({ chats: [chat('ws:p5', { kind: 'private' })], features: ['voice', 'conversation'], canAttach: true });
    const settings = createSettings(memoryStorage());
    const w = mount(ChatComposer, {
      props: { session, chat: 'ws:p5', item: null, drafts: createDrafts(memoryStorage()), replyTo: null },
      global: { plugins: [ui], provide: { [SETTINGS as symbol]: settings } }, attachTo: document.body,
    });
    await flushPromises();
    expect(w.findAll('[data-action-button]')).toHaveLength(1);
    expect(w.find('[data-voice-record]').exists()).toBe(true);
    expect(w.find('[data-conversation-start]').exists()).toBe(false);
    menuFor(w.get('[data-action-button] button').element, null, env)[0]![1]!.run();
    await flushPromises();
    expect(settings.state.chatAction).toBe('talk');
    expect(w.find('[data-conversation-start]').exists()).toBe(true);
  });
});
