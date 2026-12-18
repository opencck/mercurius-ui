import { flushPromises } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { useConversation } from '../../src/app/conversation.js';
import type { Recorder } from '../../src/app/recorder.js';
import type { ConversationLink } from '../../src/app/session.js';
import { pageReceived } from '../../src/state/index.js';
import { fakeSession, message } from '../chat/fake-session.js';

afterEach(() => {
  vi.useRealTimers();
});

/** A microphone of the test: the person speaks by calling `feed`. */
function microphone() {
  let listener: ((samples: Float32Array, rate: number) => void) | null = null;
  const state = ref<'idle' | 'asking' | 'recording' | 'failed'>('idle');
  const r: Recorder & { feed(level: number): void; on(): boolean } = {
    state,
    seconds: ref(0),
    error: ref(''),
    start: () => {
      state.value = 'recording';
      return Promise.resolve();
    },
    stop: () => {
      state.value = 'idle';
      return Promise.resolve(null);
    },
    cancel: () => {
      state.value = 'idle';
    },
    samples: (fn) => {
      listener = fn;
      return () => {
        listener = null;
      };
    },
    feed: (level) => listener?.(new Float32Array(4800).fill(level), 48000),
    on: () => listener !== null,
  };
  return r;
}

function setup(features: string[]) {
  const chat = 'ws:p5';
  const session = fakeSession({ features, pages: { [chat]: [message('m0', { text: 'старый ответ' })] } });
  const sent: string[] = [];
  const spoken: string[] = [];
  let open = true;
  const link: ConversationLink & { closed: number } = {
    closed: 0,
    send: vi.fn((pcm: string) => {
      sent.push(pcm);
      return Promise.resolve({ text: 'какая погода', open });
    }),
    close: vi.fn(() => {
      link.closed++;
      return Promise.resolve();
    }),
    speak: vi.fn((text: string) => {
      spoken.push(text);
      return Promise.resolve({ audio: 'T2dn', type: 'audio/ogg' });
    }),
  };
  const opened: string[] = [];
  Object.assign(session, { openConversation: vi.fn((c: string) => { opened.push(c); return Promise.resolve(link); }) });
  const mic = microphone();
  const played: { audio: string; stopped: boolean; ended: () => void }[] = [];
  const c = useConversation(session, () => chat, {
    recorder: mic,
    recordable: () => true,
    play: (audio, _type, ended) => {
      const p = { audio, stopped: false, ended };
      played.push(p);
      return () => {
        p.stopped = true;
      };
    },
  });
  return { session, chat, link, sent, spoken, opened, mic, played, c, close: () => { open = false; } };
}

describe('a live conversation', () => {
  it('sends the sound of the microphone in the chat and shows what is heard', async () => {
    vi.useFakeTimers();
    const x = setup(['conversation']);
    expect(x.c.available.value).toBe(true);
    await x.c.start();
    expect(x.opened).toEqual(['ws:p5']);
    expect(x.c.phase.value).toBe('listening');
    x.mic.feed(0.2);
    await vi.advanceTimersByTimeAsync(260);
    expect(x.sent).toHaveLength(1);
    // 4800 samples at 48 kHz are 1600 at 16 kHz, 3200 bytes
    expect(atob(x.sent[0]!).length).toBe(3200);
    expect(x.c.heard.value).toBe('какая погода');
    expect(x.c.canVoice.value).toBe(false);
    await x.c.stop();
    expect(x.link.closed).toBe(1);
    expect(x.mic.on()).toBe(false);
    expect(x.c.phase.value).toBe('idle');
  });

  it('shows the answers of the agent and says them aloud when the voice is on; speaking over one stops it', async () => {
    vi.useFakeTimers();
    const x = setup(['conversation', 'conversation.voice']);
    await x.c.start();
    x.c.voice.value = true;
    x.session.set(s => pageReceived(s, 'main', x.chat, { items: [message('m0', { text: 'старый ответ' }), message('m1', { text: 'Завтра солнечно.' })], next: null }, false));
    await flushPromises();
    // the answer from before the conversation is not said again
    expect(x.spoken).toEqual(['Завтра солнечно.']);
    expect(x.c.answer.value).toBe('Завтра солнечно.');
    expect(x.c.speaking.value).toBe(true);
    // while it is said, the sound is not sent; a person speaking over it stops it
    x.mic.feed(0.2);
    await vi.advanceTimersByTimeAsync(260);
    expect(x.sent).toHaveLength(0);
    for (let i = 0; i < 5; i++) {
      x.mic.feed(0.2);
    }
    expect(x.played[0]!.stopped).toBe(true);
    expect(x.c.speaking.value).toBe(false);
    // what interrupted the answer is sent, not lost
    await vi.advanceTimersByTimeAsync(260);
    expect(x.sent.length).toBeGreaterThan(0);
    await x.c.stop();
  });

  it('ends when the server ends it and keeps the answers as text without a voice', async () => {
    vi.useFakeTimers();
    const x = setup(['conversation']);
    await x.c.start();
    x.session.set(s => pageReceived(s, 'main', x.chat, { items: [message('m0'), message('m2', { text: 'Только текстом.' })], next: null }, false));
    await flushPromises();
    expect(x.c.answer.value).toBe('Только текстом.');
    expect(x.spoken).toEqual([]);
    x.close();
    x.mic.feed(0.2);
    await vi.advanceTimersByTimeAsync(260);
    expect(x.c.phase.value).toBe('idle');
    expect(x.mic.on()).toBe(false);
  });

  it('turns the microphone off when its view goes away', async () => {
    vi.useFakeTimers();
    const { effectScope } = await import('vue');
    const scope = effectScope();
    const chat = 'ws:p5';
    const session = fakeSession({ features: ['conversation'] });
    const link = { send: vi.fn(() => Promise.resolve({ text: '', open: true })), close: vi.fn(() => Promise.resolve()), speak: vi.fn(() => Promise.resolve(null)) };
    Object.assign(session, { openConversation: vi.fn(() => Promise.resolve(link)) });
    const mic = microphone();
    const c = scope.run(() => useConversation(session, () => chat, { recorder: mic, recordable: () => true }))!;
    await c.start();
    expect(mic.on()).toBe(true);
    scope.stop();
    await flushPromises();
    expect(mic.on()).toBe(false);
    expect(link.close).toHaveBeenCalled();
  });

  it('says an answer once it is whole, not while it streams', async () => {
    vi.useFakeTimers();
    const x = setup(['conversation', 'conversation.voice']);
    await x.c.start();
    x.c.voice.value = true;
    x.session.set(s => pageReceived(s, 'main', x.chat, { items: [message('m0', { text: 'старый ответ' }), message('m3', { text: '' })], next: null }, false));
    await flushPromises();
    expect(x.spoken).toEqual([]);
    x.session.set(s => pageReceived(s, 'main', x.chat, { items: [message('m0', { text: 'старый ответ' }), message('m3', { text: 'Готово.' })], next: null }, false));
    await flushPromises();
    expect(x.spoken).toEqual(['Готово.']);
    await x.c.stop();
  });

  it('is not offered without the feature', () => {
    const x = setup([]);
    expect(x.c.available.value).toBe(false);
  });
});

// spec: brief/client-app.md#живой-разговор (main repository) — the page takes sound from blob: only, not from data:
describe('the sound of an answer', () => {
  it('is made a blob of its type from base64', async () => {
    const { soundBlob } = await import('../../src/app/conversation.js');
    const blob = soundBlob(btoa('OggS\u0000\u0001'), 'audio/ogg');
    expect(blob.type).toBe('audio/ogg');
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array([79, 103, 103, 83, 0, 1]));
  });
});
