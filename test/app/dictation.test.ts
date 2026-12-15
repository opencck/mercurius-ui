import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { useDictation, type Dictation } from '../../src/app/dictation.js';
import type { Recorder, Recording } from '../../src/app/recorder.js';
import { activateInput } from '../../src/app/type-focus.js';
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
function setup(features: string[], on = true) {
  const session = fakeSession({ features });
  const dictate = vi.fn((_sound: Blob, _type: string) => Promise.resolve<string | null>('dictated words'));
  Object.assign(session, { dictate });
  const recorder = fakeRecorder();
  const text = ref('hello');
  let d!: Dictation;
  const Host = defineComponent({
    setup() {
      d = useDictation(session, () => on, recorder, () => true);
      activateInput({ insert: (s) => { text.value += s; }, focus: () => undefined, bind: () => (s) => { text.value += s; } });
      return () => h('textarea', { 'data-input': '', value: text.value, onInput: (e: Event) => { text.value = (e.target as HTMLTextAreaElement).value; } });
    },
  });
  const view = mount(Host, { attachTo: document.body });
  mounted.push(view);
  const area = view.element as HTMLTextAreaElement;
  area.focus();
  return { session, dictate, recorder, text, area, view, d: () => d };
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

  it('recognises the pieces cut at pauses while the space bar is held, in the order spoken', async () => {
    vi.useFakeTimers();
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const s = setup(['dictation']);
    s.text.value = '';
    let loud = 0.002;
    const pieces: string[] = [];
    let n = 0;
    Object.assign(s.recorder, {
      level: () => (s.recorder.state.value === 'recording' ? loud : null),
      split: (): Promise<Recording | null> => {
        n++;
        pieces.push('piece ' + n);
        return Promise.resolve({ blob: new Blob(['piece ' + n]), type: 'audio/webm', duration: 4, name: 'p.webm' });
      },
    });
    const answers = ['first part', 'second part', 'tail'];
    s.dictate.mockImplementation(() => Promise.resolve(answers.shift() ?? ''));
    const advance = async (ms: number): Promise<void> => {
      for (let i = 0; i < ms / 50; i++) {
        now += 50;
        await vi.advanceTimersByTimeAsync(50);
      }
    };
    press('keydown', 0);
    press('keydown', 600, true);
    await flushPromises();
    expect(s.d().phase.value).toBe('recording');
    await advance(200);
    loud = 0.3;
    await advance(3500);
    loud = 0.002;
    await advance(900);
    expect(pieces).toEqual(['piece 1']);
    await flushPromises();
    expect(s.text.value).toBe('first part');
    expect(s.d().phase.value).toBe('recording');
    loud = 0.3;
    await advance(3500);
    loud = 0.002;
    await advance(900);
    // the last piece: speech after the second pause
    loud = 0.3;
    await advance(600);
    press('keyup', 99999);
    await flushPromises();
    await vi.advanceTimersByTimeAsync(10);
    await flushPromises();
    expect(pieces).toEqual(['piece 1', 'piece 2']);
    expect(s.text.value).toBe('first part second part tail');
    expect(s.d().phase.value).toBe('idle');
    vi.useRealTimers();
  });

  it('does not recognise a tail of silence after the last piece', async () => {
    vi.useFakeTimers();
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const s = setup(['dictation']);
    s.text.value = '';
    let loud = 0.002;
    Object.assign(s.recorder, {
      level: () => (s.recorder.state.value === 'recording' ? loud : null),
      split: (): Promise<Recording | null> => Promise.resolve({ blob: new Blob(['p']), type: 'audio/webm', duration: 4, name: 'p.webm' }),
    });
    s.dictate.mockImplementation(() => Promise.resolve('words'));
    const advance = async (ms: number): Promise<void> => {
      for (let i = 0; i < ms / 50; i++) {
        now += 50;
        await vi.advanceTimersByTimeAsync(50);
      }
    };
    press('keydown', 0);
    press('keydown', 600, true);
    await flushPromises();
    await advance(200);
    loud = 0.3;
    await advance(3500);
    loud = 0.002;
    await advance(2000);
    press('keyup', 99999);
    await flushPromises();
    expect(s.dictate).toHaveBeenCalledTimes(1);
    expect(s.text.value).toBe('words');
    vi.useRealTimers();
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

    it('sends the sound as it is spoken, shows the text heard so far and puts the whole text in', async () => {
      const s = streamed(['раз', 'раз два'], 'Раз, два, три.');
      press('keydown', 0);
      press('keydown', 600, true);
      await flushPromises();
      expect(s.fed()).toBe(true);
      s.feed(4800);
      await vi.advanceTimersByTimeAsync(260);
      expect(s.sent).toHaveLength(1);
      // 4800 samples at 48 kHz are 1600 at 16 kHz, 3200 bytes
      expect(atob(s.sent[0]!).length).toBe(3200);
      expect(s.d().partial.value).toBe('раз');
      s.feed(4800);
      press('keyup', 3000);
      await vi.advanceTimersByTimeAsync(500);
      await flushPromises();
      expect(s.sent).toHaveLength(2);
      expect(s.link.close).toHaveBeenCalled();
      expect(s.dictate).not.toHaveBeenCalled();
      expect(s.text.value).toBe('Раз, два, три.');
      expect(s.d().partial.value).toBe('');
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

    it('goes on in pieces when the stream breaks while speaking', async () => {
      const s = streamed([null], 'never');
      press('keydown', 0);
      press('keydown', 600, true);
      await flushPromises();
      s.feed(4800);
      await vi.advanceTimersByTimeAsync(260);
      expect(s.link.cancel).toHaveBeenCalled();
      expect(s.fed()).toBe(false);
      press('keyup', 3000);
      await vi.advanceTimersByTimeAsync(500);
      await flushPromises();
      expect(s.link.close).not.toHaveBeenCalled();
      expect(s.dictate).toHaveBeenCalledTimes(1);
      expect(s.text.value).toBe('dictated words');
      vi.useRealTimers();
    });
  });
});

