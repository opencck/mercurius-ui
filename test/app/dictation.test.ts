import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { useDictation, type Dictation } from '../../src/app/dictation.js';
import { decodeModels, defaultModel, resolveChoice, type DictationChoice, type LocalDictation } from '../../src/app/dictation-models.js';
import type { Recorder, Recording } from '../../src/app/recorder.js';
import { activateInput, liveText } from '../../src/app/type-focus.js';
import { fakeSession } from '../chat/fake-session.js';

/** the hosts mounted by a test: each listens on the window until unmounted */
const mounted: { unmount(): void }[] = [];

afterEach(() => {
  mounted.splice(0).forEach(v => v.unmount());
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

function fakeRecorder(): Recorder & { started: number } {
  const state = ref<'idle' | 'asking' | 'recording' | 'failed'>('idle');
  const r: Recorder & { started: number } = {
    started: 0,
    state,
    seconds: ref(0),
    error: ref(''),
    start: () => {
      r.started++;
      state.value = 'recording';
      return Promise.resolve();
    },
    stop: (): Promise<Recording | null> => {
      state.value = 'idle';
      return Promise.resolve({ blob: new Blob(['s']), type: 'audio/webm', duration: 2, name: 'v.webm' });
    },
    cancel: () => {
      state.value = 'idle';
    },
  };
  return r;
}

/** A chat input on the page with its dictation, as the app has it. */
function setup(features: string[], on = true, choice: DictationChoice = { kind: 'default' }, local: LocalDictation | null = null) {
  const session = fakeSession({ features });
  const dictate = vi.fn((_sound: Blob, _type: string, _model?: string) => Promise.resolve<string | null>('dictated words'));
  const refresh = vi.fn(() => Promise.resolve());
  Object.assign(session, { dictate, refreshFeatures: refresh });
  const recorder = fakeRecorder();
  const text = ref('hello');
  let d!: Dictation;
  const Host = defineComponent({
    setup() {
      d = useDictation(session, () => on, recorder, () => true, () => choice, local);
      activateInput({ insert: (s) => { text.value += s; }, focus: () => undefined, live: () => liveText(() => text.value, (v) => { text.value = v; }) });
      return () => h('textarea', { 'data-input': '', value: text.value, onInput: (e: Event) => { text.value = (e.target as HTMLTextAreaElement).value; } });
    },
  });
  const view = mount(Host, { attachTo: document.body });
  mounted.push(view);
  const area = view.element as HTMLTextAreaElement;
  area.focus();
  return { session, dictate, refresh, recorder, text, area, view, d: () => d };
}

const press = (type: 'keydown' | 'keyup', at: number, repeat = false): KeyboardEvent => {
  const e = new KeyboardEvent(type, { key: ' ', code: 'Space', repeat, bubbles: true, cancelable: true });
  Object.defineProperty(e, 'timeStamp', { value: at });
  document.activeElement!.dispatchEvent(e);
  return e;
};

describe('dictation by holding the space bar', () => {
  it('records while the space bar is held and puts the recognised words into the input', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(0);
    const s = setup(['dictation']);
    s.area.value = 'hello ';
    s.area.setSelectionRange(6, 6);
    s.area.dispatchEvent(new Event('input'));
    press('keydown', 0);
    const repeat = press('keydown', 600, true);
    expect(repeat.defaultPrevented).toBe(true);
    expect(s.recorder.started).toBe(1);
    // the space the first press typed is taken back
    expect(s.text.value).toBe('hello');
    expect(s.d().phase.value).toBe('recording');
    press('keyup', 2000);
    await flushPromises();
    expect(s.dictate).toHaveBeenCalled();
    expect(s.text.value).toBe('hello dictated words');
    expect(s.d().phase.value).toBe('idle');
    s.view.unmount();
    vi.restoreAllMocks();
  });

  it('leaves the space bar alone when the switch is off or the agent does not recognise speech', () => {
    const off = setup(['dictation'], false);
    press('keydown', 0);
    expect(press('keydown', 600, true).defaultPrevented).toBe(false);
    expect(off.recorder.started).toBe(0);
    off.view.unmount();
    const none = setup([]);
    press('keydown', 0);
    press('keydown', 600, true);
    expect(none.recorder.started).toBe(0);
    expect(none.d().available.value).toBe(false);
    none.view.unmount();
  });

  it('keeps the space bar of a field that is not an input of a chat', () => {
    const s = setup(['dictation']);
    const search = document.createElement('input');
    document.body.append(search);
    search.focus();
    press('keydown', 0);
    expect(press('keydown', 600, true).defaultPrevented).toBe(false);
    expect(s.recorder.started).toBe(0);
    s.view.unmount();
  });

  it('tells when the speech was not recognised', async () => {
    const s = setup(['dictation']);
    s.dictate.mockResolvedValueOnce(null);
    press('keydown', 0);
    press('keydown', 600, true);
    press('keyup', 2000);
    await flushPromises();
    expect(s.d().problem.value).not.toBe('');
    expect(s.text.value).toBe('hello');
    s.view.unmount();
  });

  it('sends one recording, whole, when the agent takes no stream — whatever the device gives', async () => {
    const s = setup(['dictation']);
    s.text.value = '';
    const samples = vi.fn(() => () => undefined);
    Object.assign(s.recorder, { samples });
    expect(s.d().mode.value).toBe('whole');
    press('keydown', 0);
    press('keydown', 600, true);
    await flushPromises();
    press('keyup', 9000);
    await flushPromises();
    // the samples of the microphone are not taken: nothing is cut, the recording goes as it is
    expect(samples).not.toHaveBeenCalled();
    expect(s.dictate).toHaveBeenCalledTimes(1);
    expect(s.dictate.mock.calls[0]![1]).toBe('audio/webm');
    expect(s.text.value).toBe('dictated words');
  });

  it('takes its words back out of the input when the dictation is dropped', async () => {
    const s = setup(['dictation']);
    press('keydown', 0);
    press('keydown', 600, true);
    await flushPromises();
    window.dispatchEvent(new Event('blur'));
    await flushPromises();
    expect(s.dictate).not.toHaveBeenCalled();
    expect(s.text.value).toBe('hello');
    expect(s.d().phase.value).toBe('idle');
  });

  it('asks the agent again what it takes while the voice input is on', async () => {
    vi.useFakeTimers();
    const s = setup(['dictation']);
    await vi.advanceTimersByTimeAsync(61000);
    expect(s.refresh).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('asks as well while the agent recognises no speech, and leaves it alone when the input is off and speech is there', async () => {
    vi.useFakeTimers();
    const none = setup([], false);
    const off = setup(['dictation'], false);
    await vi.advanceTimersByTimeAsync(61000);
    expect(none.refresh).toHaveBeenCalledTimes(1);
    expect(off.refresh).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('does not show an older error of the agent when the recording gave no sound', async () => {
    const s = setup(['dictation']);
    s.session.error.value = 'projects: an answer of a wrong shape';
    Object.assign(s.recorder, { stop: () => Promise.resolve(null) });
    press('keydown', 0);
    press('keydown', 600, true);
    await flushPromises();
    press('keyup', 3000);
    await flushPromises();
    expect(s.dictate).not.toHaveBeenCalled();
    expect(s.d().problem.value).not.toContain('projects');
    expect(s.d().problem.value).not.toBe('');
  });

  it('recognises the whole recording on a device that gives no samples', async () => {
    const s = setup(['dictation']);
    s.text.value = '';
    press('keydown', 0);
    press('keydown', 600, true);
    await flushPromises();
    press('keyup', 3000);
    await flushPromises();
    expect(s.dictate).toHaveBeenCalledTimes(1);
    expect(s.dictate.mock.calls[0]![1]).toBe('audio/webm');
    expect(s.text.value).toBe('dictated words');
  });

  describe('with a model that takes a stream', () => {
    function streamed(sends: (string | null)[], close: string | null) {
      vi.useFakeTimers();
      vi.spyOn(performance, 'now').mockReturnValue(0);
      const s = setup(['dictation', 'dictation.stream']);
      s.text.value = '';
      let feed: ((samples: Float32Array, rate: number) => void) | null = null;
      Object.assign(s.recorder, {
        samples: (fn: (samples: Float32Array, rate: number) => void) => {
          feed = fn;
          return () => {
            feed = null;
          };
        },
      });
      const sent: string[] = [];
      const link = {
        send: vi.fn((pcm: string) => {
          sent.push(pcm);
          return Promise.resolve(sends.length > 0 ? sends.shift()! : 'still');
        }),
        close: vi.fn(() => Promise.resolve(close)),
        cancel: vi.fn(),
      };
      Object.assign(s.session, { openSpeechStream: vi.fn(() => Promise.resolve(link)) });
      return { ...s, link, sent, feed: (n: number) => feed?.(new Float32Array(n).fill(0.25), 48000), fed: () => feed !== null };
    }

    it('sends the sound as it is spoken and writes the text into the input while it grows', async () => {
      const s = streamed(['раз', 'раз два'], 'Раз, два, три.');
      s.text.value = 'уже было';
      expect(s.d().mode.value).toBe('stream');
      press('keydown', 0);
      press('keydown', 600, true);
      await flushPromises();
      expect(s.fed()).toBe(true);
      s.feed(4800);
      await vi.advanceTimersByTimeAsync(260);
      expect(s.sent).toHaveLength(1);
      // 4800 samples at 48 kHz are 1600 at 16 kHz, 3200 bytes
      expect(atob(s.sent[0]!).length).toBe(3200);
      // the words heard so far stand in the input, after what was there
      expect(s.text.value).toBe('уже было раз');
      s.feed(4800);
      press('keyup', 3000);
      await vi.advanceTimersByTimeAsync(500);
      await flushPromises();
      expect(s.sent).toHaveLength(2);
      expect(s.link.close).toHaveBeenCalled();
      expect(s.dictate).not.toHaveBeenCalled();
      // the whole text takes the place of the words heard so far
      expect(s.text.value).toBe('уже было Раз, два, три.');
      expect(s.d().phase.value).toBe('idle');
      vi.useRealTimers();
    });

    it('recognises the recording as a file when the stream gives no text', async () => {
      const s = streamed([], null);
      press('keydown', 0);
      press('keydown', 600, true);
      await flushPromises();
      s.feed(4800);
      press('keyup', 3000);
      await vi.advanceTimersByTimeAsync(500);
      await flushPromises();
      expect(s.dictate).toHaveBeenCalledTimes(1);
      expect(s.text.value).toBe('dictated words');
      vi.useRealTimers();
    });

    it('goes on as a recording when the stream breaks while speaking', async () => {
      const s = streamed(['раз', null], 'never');
      press('keydown', 0);
      press('keydown', 600, true);
      await flushPromises();
      s.feed(4800);
      await vi.advanceTimersByTimeAsync(260);
      expect(s.text.value).toBe('раз');
      s.feed(4800);
      await vi.advanceTimersByTimeAsync(260);
      expect(s.link.cancel).toHaveBeenCalled();
      // the samples are no longer taken, the words heard stay, and the agent is asked what it takes now
      expect(s.fed()).toBe(false);
      expect(s.text.value).toBe('раз');
      expect(s.refresh).toHaveBeenCalled();
      press('keyup', 3000);
      await vi.advanceTimersByTimeAsync(500);
      await flushPromises();
      expect(s.link.close).not.toHaveBeenCalled();
      expect(s.dictate).toHaveBeenCalledTimes(1);
      expect(s.dictate.mock.calls[0]![1]).toBe('audio/webm');
      // the recording holds the whole speech: its text replaces the words of the stream
      expect(s.text.value).toBe('dictated words');
      vi.useRealTimers();
    });

    it('records whole when the stream does not open', async () => {
      const s = streamed([], 'never');
      Object.assign(s.session, { openSpeechStream: vi.fn(() => Promise.resolve(null)) });
      press('keydown', 0);
      press('keydown', 600, true);
      await flushPromises();
      expect(s.fed()).toBe(false);
      press('keyup', 3000);
      await vi.advanceTimersByTimeAsync(500);
      await flushPromises();
      expect(s.dictate).toHaveBeenCalledTimes(1);
      expect(s.text.value).toBe('dictated words');
      vi.useRealTimers();
    });
  });
});

describe('the model of the dictation', () => {
  it('reads the choice against the lists', () => {
    const server = decodeModels({ models: [{ id: 'parakeet:unified', title: 'unified', traits: ['file', 'stream'] }, { id: 'openrouter:whisper', traits: ['file'] }, { id: 'local:sneaky', traits: ['file'] }, 7], default: 'parakeet:unified' });
    expect(server?.models.map(m => m.id)).toEqual(['parakeet:unified', 'openrouter:whisper']);
    expect(resolveChoice('', server, [])).toEqual({ kind: 'default' });
    // the agent's choice on a computer with its own model: that model, taken for the agent's choice
    expect(resolveChoice('', server, [{ id: 'local:tinyasr', title: 'tinyasr', traits: ['stream'], local: true }])).toEqual({ kind: 'local', id: 'local:tinyasr', auto: true });
    expect(defaultModel(server, [{ id: 'local:tinyasr', title: 'tinyasr', traits: ['stream'], local: true }])?.id).toBe('local:tinyasr');
    expect(defaultModel(server, [])?.id, 'no model here: what the server takes').toBe('parakeet:unified');
    expect(defaultModel(null, [])).toBeNull();
    expect(resolveChoice('parakeet:unified', server, [])).toEqual({ kind: 'server', id: 'parakeet:unified', stream: true });
    expect(resolveChoice('openrouter:whisper', server, [])).toEqual({ kind: 'server', id: 'openrouter:whisper', stream: false });
    expect(resolveChoice('nemotron:gone', server, [])).toEqual({ kind: 'missing', id: 'nemotron:gone' });
    expect(resolveChoice('local:tinyasr', server, [{ id: 'local:tinyasr', title: 'tinyasr', traits: ['stream'], local: true }])).toEqual({ kind: 'local', id: 'local:tinyasr' });
    expect(resolveChoice('local:tinyasr', server, [])).toEqual({ kind: 'local-missing', id: 'local:tinyasr' });
    expect(resolveChoice('parakeet:unified', null, [])).toEqual({ kind: 'default' });
    expect(decodeModels({ models: [{ id: '*' }, { id: 'a b' }, { id: 'ok:1' }] })?.models.map(m => m.id)).toEqual(['ok:1']);
  });

  it('sends a recording to the model chosen when it takes no stream', async () => {
    const s = setup(['dictation', 'dictation.stream'], true, { kind: 'server', id: 'openrouter:whisper', stream: false });
    Object.assign(s.recorder, { samples: () => () => undefined });
    expect(s.d().mode.value).toBe('whole');
    press('keydown', 0);
    press('keydown', 600, true);
    press('keyup', 2000);
    await flushPromises();
    expect(s.dictate.mock.calls[0]![2]).toBe('openrouter:whisper');
  });

  it('opens the stream of the model chosen', async () => {
    const s = setup(['dictation'], true, { kind: 'server', id: 'parakeet:unified', stream: true });
    Object.assign(s.recorder, { samples: () => () => undefined });
    const open = vi.fn((_model?: string) => Promise.resolve(null));
    Object.assign(s.session, { openSpeechStream: open });
    expect(s.d().mode.value).toBe('stream');
    press('keydown', 0);
    press('keydown', 600, true);
    await flushPromises();
    expect(open).toHaveBeenCalledWith('parakeet:unified');
    press('keyup', 2000);
    await flushPromises();
    // the stream did not open: the recording goes by the agent's choice
    expect(s.dictate.mock.calls[0]![2]).toBeUndefined();
  });

  it('never sends the sound of a model of this computer to the server', async () => {
    const open = vi.fn((_model: string) => Promise.resolve(null));
    const local: LocalDictation = { models: () => [{ id: 'local:tinyasr', title: 'tinyasr', traits: ['stream'], local: true }], open };
    const s = setup([], true, { kind: 'local', id: 'local:tinyasr' }, local);
    Object.assign(s.recorder, { samples: () => () => undefined });
    expect(s.d().available.value).toBe(true);
    press('keydown', 0);
    press('keydown', 600, true);
    press('keyup', 2000);
    await flushPromises();
    expect(open).toHaveBeenCalledWith('local:tinyasr');
    expect(s.dictate).not.toHaveBeenCalled();
    expect(s.d().problem.value).not.toBe('');
  });
});

describe('the model of this computer', () => {
  it('gets the sound of a short dictation even when it answers after the space bar is let go', async () => {
    let answer!: (l: { send: (p: string) => Promise<string | null>; close: () => Promise<string | null>; cancel: () => void } | null) => void;
    const sent: string[] = [];
    const link = { send: vi.fn((p: string) => { sent.push(p); return Promise.resolve('при'); }), close: vi.fn(() => Promise.resolve('Привет.')), cancel: vi.fn() };
    const local: LocalDictation = { models: () => [{ id: 'local:tinyasr', title: 'tinyasr', traits: ['stream'], local: true }], open: () => new Promise(res => { answer = res; }) };
    const s = setup([], true, { kind: 'local', id: 'local:tinyasr' }, local);
    s.text.value = '';
    let feed: ((samples: Float32Array, rate: number) => void) | null = null;
    Object.assign(s.recorder, { samples: (fn: (samples: Float32Array, rate: number) => void) => { feed = fn; return () => { feed = null; }; } });
    press('keydown', 0);
    press('keydown', 600, true);
    await flushPromises();
    feed!(new Float32Array(4800).fill(0.25), 48000);
    press('keyup', 1200);
    await flushPromises();
    answer(link);
    await flushPromises();
    await flushPromises();
    expect(sent).toHaveLength(1);
    expect(link.close).toHaveBeenCalled();
    expect(link.cancel).not.toHaveBeenCalled();
    expect(s.text.value).toBe('Привет.');
    expect(s.dictate).not.toHaveBeenCalled();
  });

  it('falls back to the server when the model taken for the agent\'s choice gives nothing', async () => {
    const open = vi.fn((_model: string) => Promise.resolve(null));
    const local: LocalDictation = { models: () => [{ id: 'local:tinyasr', title: 'tinyasr', traits: ['stream'], local: true }], open };
    const s = setup([], true, { kind: 'local', id: 'local:tinyasr', auto: true }, local);
    Object.assign(s.recorder, { samples: () => () => undefined });
    press('keydown', 0);
    press('keydown', 600, true);
    press('keyup', 2000);
    await flushPromises();
    expect(open).toHaveBeenCalledWith('local:tinyasr');
    expect(s.dictate).toHaveBeenCalled();
    expect(s.dictate.mock.calls[0]![2], 'the server\'s own choice').toBeUndefined();
  });

  it('does not dictate at all when the model of this computer is gone', async () => {
    const s = setup(['dictation', 'dictation.stream'], true, { kind: 'local-missing', id: 'local:tinyasr' }, null);
    Object.assign(s.recorder, { samples: () => () => undefined });
    press('keydown', 0);
    press('keydown', 600, true);
    press('keyup', 2000);
    await flushPromises();
    expect(s.recorder.started).toBe(0);
    expect(s.dictate).not.toHaveBeenCalled();
    expect(s.d().problem.value).not.toBe('');
  });
});

describe('the words of a dictation in a draft', () => {
  it('stand after what is there and are replaced as they grow', () => {
    let draft = 'привет';
    const say = liveText(() => draft, (v) => { draft = v; });
    say('раз');
    expect(draft).toBe('привет раз');
    say('раз два');
    expect(draft).toBe('привет раз два');
    say('');
    expect(draft).toBe('привет');
  });

  it('need no space after an empty draft or a space', () => {
    let draft = '';
    liveText(() => draft, (v) => { draft = v; })('раз');
    expect(draft).toBe('раз');
    draft = 'так: ';
    liveText(() => draft, (v) => { draft = v; })('раз');
    expect(draft).toBe('так: раз');
  });

  it('keep what the person typed meanwhile', () => {
    let draft = 'a';
    const say = liveText(() => draft, (v) => { draft = v; });
    say('раз');
    draft += '!';
    say('раз два');
    expect(draft).toBe('a раз! раз два');
  });
});
