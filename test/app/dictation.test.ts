import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { useDictation, type Dictation } from '../../src/app/dictation.js';
import type { Recorder, Recording } from '../../src/app/recorder.js';
import { activateInput } from '../../src/app/type-focus.js';
import { fakeSession } from '../chat/fake-session.js';

afterEach(() => {
  document.body.innerHTML = '';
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
});
