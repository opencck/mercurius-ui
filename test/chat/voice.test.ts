import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { decodeEvent, decodeFiles } from '../../src/protocol/events.js';
import { eventApplied, emptyConversation } from '../../src/state/conversation.js';
import { createRecorder, MAX_VOICE_SECONDS, type RecorderEnv } from '../../src/app/recorder.js';
import { createImages, isAudio } from '../../src/app/images.js';
import { createDrafts } from '../../src/app/drafts.js';
import { memoryStorage } from '../../src/settings/index.js';
import VoiceMessage from '../../src/chat/VoiceMessage.vue';
import ChatComposer from '../../src/chat/ChatComposer.vue';
import { chat, fakeSession, message } from './fake-session.js';

const global = { plugins: [ui] };

/** a MediaRecorder that records one chunk */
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
    this.listeners.dataavailable?.forEach(fn => fn({ data: new Blob(['opus'], { type: 'audio/webm' }) }));
    this.listeners.stop?.forEach(fn => fn({ data: new Blob() }));
  }
  addEventListener(type: string, fn: (e: { data: Blob }) => void): void {
    (this.listeners[type] ??= []).push(fn);
  }
}

function env(o: { deny?: boolean } = {}) {
  let now = 1_000_000;
  const timers: { at: number; fn: () => void }[] = [];
  const stopped = vi.fn();
  const stream = { getTracks: () => [{ stop: stopped }] } as unknown as MediaStream;
  const e: RecorderEnv = {
    media: { getUserMedia: () => (o.deny === true ? Promise.reject(new Error('NotAllowedError')) : Promise.resolve(stream)) },
    Recorder: FakeRecorder,
    now: () => now,
    clock: { later: (ms, fn) => { const t = { at: now + ms, fn }; timers.push(t); return () => timers.splice(timers.indexOf(t), 1); } },
  };
  return {
    e, stopped,
    advance(ms: number) {
      now += ms;
      for (const t of timers.filter(x => x.at <= now)) {
        timers.splice(timers.indexOf(t), 1);
        t.fn();
      }
    },
  };
}

describe('the protocol of voice messages', () => {
  it('reads the kind, the length and the words of a file', () => {
    expect(decodeFiles([{ name: 'voice.webm', mime: 'audio/webm', size: 10, file: 'f1', kind: 'voice', duration: 7, transcript: 'hello' }]))
      .toEqual([{ name: 'voice.webm', mime: 'audio/webm', size: 10, file: 'f1', kind: 'voice', duration: 7, transcript: 'hello' }]);
    expect(decodeFiles([{ name: 'a.txt', mime: null, size: 1, file: 'f2' }])).toEqual([{ name: 'a.txt', mime: null, size: 1, file: 'f2' }]);
    expect(decodeFiles([{ name: 'v', mime: null, size: 1, file: 'f', transcript: 5 }])).toBeNull();
  });

  it('puts the words of the agent to the file of the message they were said in', () => {
    const e = decodeEvent({ chat: 'ws:p5', seq: 4, type: 'transcript', payload: { message: 'm1', file: 'f1', text: 'buy milk' } });
    expect(e).toMatchObject({ type: 'transcript', message: 'm1', file: 'f1', text: 'buy milk', seq: 4 });
    const c = { ...emptyConversation('ws:p5'), messages: [message('m1', { author: 'person', files: [{ name: 'v.webm', mime: 'audio/webm', size: 3, file: 'f1', kind: 'voice' }] })] };
    const next = eventApplied(c, e!);
    expect(next.messages[0]!.files[0]!.transcript).toBe('buy milk');
    expect(eventApplied(c, { type: 'transcript', chat: 'ws:p5', seq: 5, message: 'm404', file: 'f1', text: 'x' })).toBe(c);
    expect(decodeEvent({ chat: 'ws:p5', type: 'transcript', payload: { message: 'm1', file: 'f1', text: 'x' } })).toBeNull();
  });

  it('knows a sound by its kind, type or name', () => {
    expect(isAudio({ name: 'x.bin', mime: null, kind: 'voice' })).toBe(true);
    expect(isAudio({ name: 'x', mime: 'audio/ogg; codecs=opus' })).toBe(true);
    expect(isAudio({ name: 'song.mp3', mime: null })).toBe(true);
    expect(isAudio({ name: 'pic.png', mime: 'image/png' })).toBe(false);
  });
});

describe('the recorder', () => {
  it('records after the button, gives the sound with its length and lets the microphone go', async () => {
    const x = env();
    const r = createRecorder(() => undefined, x.e);
    await r.start();
    expect(r.state.value).toBe('recording');
    x.advance(3000);
    expect(r.seconds.value).toBe(3);
    const got = await r.stop();
    expect(got).toMatchObject({ type: 'audio/webm', duration: 3 });
    expect(got!.name).toMatch(/^voice-.*\.webm$/);
    expect(x.stopped).toHaveBeenCalled();
    expect(r.state.value).toBe('idle');
  });

  it('throws the sound away on cancel and says when the microphone is not allowed', async () => {
    const x = env();
    const r = createRecorder(() => undefined, x.e);
    await r.start();
    r.cancel();
    expect(r.state.value).toBe('idle');
    const denied = createRecorder(() => undefined, env({ deny: true }).e);
    await denied.start();
    expect([denied.state.value, denied.error.value]).toEqual(['failed', 'denied']);
    const none = createRecorder(() => undefined, { ...x.e, Recorder: undefined });
    await none.start();
    expect(none.error.value).toBe('unavailable');
  });

  it('cuts a piece and goes on with the same microphone, measuring the loudness', async () => {
    const x = env();
    let made = 0;
    class Counting extends FakeRecorder {
      constructor(st: MediaStream, op?: { mimeType?: string }) {
        super(st, op);
        made++;
      }
    }
    const analyser = { fftSize: 0, getFloatTimeDomainData: (out: Float32Array) => out.fill(0.5) };
    const tap = { connect: vi.fn(), onaudioprocess: null as null | ((e: { inputBuffer: { getChannelData(c: number): Float32Array } }) => void) };
    class Audio {
      sampleRate = 48000;
      destination = {};
      createMediaStreamSource() { return { connect: () => undefined }; }
      createAnalyser() { return analyser; }
      createScriptProcessor() { return tap; }
      close() { return Promise.resolve(); }
    }
    const r = createRecorder(() => undefined, { ...x.e, Recorder: Counting, Audio });
    const heard: number[] = [];
    const off = r.samples!((s, rate) => heard.push(s.length, rate));
    expect(r.level!()).toBeNull();
    await r.start();
    expect(r.level!()).toBeCloseTo(0.5);
    tap.onaudioprocess!({ inputBuffer: { getChannelData: () => new Float32Array(4096) } });
    expect(heard).toEqual([4096, 48000]);
    expect(tap.connect).toHaveBeenCalled();
    off();
    tap.onaudioprocess!({ inputBuffer: { getChannelData: () => new Float32Array(4096) } });
    expect(heard).toHaveLength(2);
    x.advance(4000);
    const first = await r.split!();
    expect(first).toMatchObject({ duration: 4 });
    expect(r.state.value).toBe('recording');
    expect(x.stopped).not.toHaveBeenCalled();
    expect(made).toBe(2);
    x.advance(2000);
    const last = await r.stop();
    expect(last).toMatchObject({ duration: 2 });
    expect(x.stopped).toHaveBeenCalled();
    expect(r.level!()).toBeNull();
  });

  it('stops by itself at the longest length and hands the sound over', async () => {
    const x = env();
    const got: number[] = [];
    const r = createRecorder(v => got.push(v.duration), x.e);
    await r.start();
    for (let i = 0; i < MAX_VOICE_SECONDS; i++) {
      x.advance(1000);
    }
    await flushPromises();
    expect(got).toEqual([MAX_VOICE_SECONDS]);
    expect(r.state.value).toBe('idle');
  });
});

describe('a voice message in the feed', () => {
  it('loads the sound only when asked and shows the recognized words', async () => {
    const fetchSound = vi.fn(() => Promise.resolve(new Blob(['opus'], { type: 'audio/webm' })));
    const images = createImages(() => Promise.resolve('/api/app/files/x'), fetchSound, { make: () => 'blob:1', revoke: () => undefined });
    const w = mount(VoiceMessage, { props: { chat: 'ws:p5', file: { name: 'v.webm', mime: 'audio/webm', size: 4, file: 'f1', kind: 'voice', duration: 65, transcript: 'buy milk' }, images }, global });
    expect(w.text()).toContain('1:05');
    expect(w.get('[data-transcript]').text()).toBe('buy milk');
    expect(fetchSound).not.toHaveBeenCalled();
    await w.get('[data-voice-play]').trigger('click');
    await flushPromises();
    expect(fetchSound).toHaveBeenCalledOnce();
    expect(w.get('audio').attributes('src')).toBe('blob:1');
  });
});

describe('the record button of the composer', () => {
  afterEach(() => vi.unstubAllGlobals());

  const mountComposer = (features: string[]) => {
    const session = fakeSession({ chats: [chat('ws:p5', { kind: 'private' })], features, canAttach: true });
    const w = mount(ChatComposer, { props: { session, chat: 'ws:p5', item: null, drafts: createDrafts(memoryStorage()), replyTo: null }, global });
    return { session, w };
  };

  it('is there only where the agent recognizes speech and the device records', () => {
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia: () => Promise.resolve({ getTracks: () => [] }) } });
    expect(mountComposer(['marks']).w.find('[data-voice-record]').exists()).toBe(false);
    expect(mountComposer(['voice']).w.find('[data-voice-record]').exists()).toBe(true);
    vi.unstubAllGlobals();
    expect(mountComposer(['voice']).w.find('[data-voice-record]').exists()).toBe(false);
  });

  it('records and sends the sound as a voice file', async () => {
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia: () => Promise.resolve({ getTracks: () => [] }) } });
    const { session, w } = mountComposer(['voice']);
    await w.get('[data-voice-record]').trigger('click');
    await flushPromises();
    expect(w.find('[data-recording]').exists()).toBe(true);
    await w.get('[data-voice-send]').trigger('click');
    await flushPromises();
    expect(session.calls.send).toHaveBeenCalledOnce();
    const [to, text, opts] = session.calls.send.mock.calls[0]!;
    expect([to, text]).toEqual(['ws:p5', '']);
    expect((opts as { files: { type: string; voice: { duration: number } }[] }).files[0]).toMatchObject({ type: 'audio/webm', voice: { duration: 1 } });
    expect(w.find('[data-recording]').exists()).toBe(false);
  });
});
