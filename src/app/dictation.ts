// Dictation by holding the space bar: while the switch in the header is on, holding the space bar in the input of a chat
// or a console (or with the focus on no field) records the voice; letting it go sends the sound to the agent, which
// recognises it, and the text comes into the input where it started — the person reads and sends it. Fast typing is
// never touched (hold.ts); a field that is not an input of a chat (the search, a dialog) keeps its space bar. While the
// person speaks, the recording is cut at the pauses (pauses.ts) and each piece is recognised at once: its text comes
// into the input in the order spoken, without waiting for the space bar to be let go.
// spec: brief/client-app.md#голос-в-клиентском-приложении (main repository) — диктовка удержанием пробела
import { computed, onUnmounted, ref, type ComputedRef, type Ref } from 'vue';
import { t } from '../i18n.js';
import { HOLD_MS, holdStep, IDLE, type HoldState } from './hold.js';
import { pausesFrom, pauseStep, spoke, type PauseState } from './pauses.js';
import { canRecord, createRecorder, type Recorder, type Recording } from './recorder.js';
import type { Session } from './session.js';
import { activeInput } from './type-focus.js';

export type DictationPhase = 'idle' | 'recording' | 'recognising';

export interface Dictation {
  /** the server recognises dictation and this device records sound */
  readonly available: ComputedRef<boolean>;
  /** why it is not available, for the switch; '' — it is */
  readonly why: ComputedRef<string>;
  readonly phase: Ref<DictationPhase>;
  readonly seconds: Ref<number>;
  /** what went wrong with the last dictation; '' — nothing */
  readonly problem: Ref<string>;
  stop(): void;
}

/** The inputs of chats and consoles: the space bar dictates there; any other field keeps it. */
const INPUTS = 'textarea[data-input], textarea[data-console-input]';

const isDialogOpen = (): boolean => document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [data-context-menu]') !== null;

/** Takes back the space the first press typed: in the focused input, else at the end of the active one. */
function eraseSpace(): void {
  const el = document.activeElement;
  if (el instanceof HTMLTextAreaElement && el.matches(INPUTS)) {
    const at = el.selectionStart;
    if (at > 0 && el.value[at - 1] === ' ' && at === el.selectionEnd) {
      el.value = el.value.slice(0, at - 1) + el.value.slice(at);
      el.setSelectionRange(at - 1, at - 1);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
}

/** Puts the text after what is there, with one space between. */
const joined = (add: (s: string) => void, before: () => string, text: string): void => {
  const prev = before();
  add((prev === '' || /\s$/.test(prev) ? '' : ' ') + text);
};

/** how often the loudness is read while recording */
const METER_MS = 50;

export function useDictation(session: Session, enabled: () => boolean, recorder: Recorder = createRecorder(() => undefined), recordable: () => boolean = canRecord): Dictation {
  const phase = ref<DictationPhase>('idle');
  const problem = ref('');
  const available = computed(() => session.has('dictation') && recordable());
  const why = computed(() => (!session.has('dictation') ? t('dictation.noSpeech') : !recordable() ? t('voice.unavailable') : ''));
  let state: HoldState = IDLE;
  /** where the text of the recording now goes: bound to its chat when it started */
  let deliver: ((s: string) => void) | null = null;
  let current: () => string = () => '';

  const mayStart = (e: KeyboardEvent): boolean => {
    if (!enabled() || !available.value || phase.value === 'recognising' || isDialogOpen() || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.isComposing) {
      return false;
    }
    const el = document.activeElement;
    const inField = el !== null && el !== document.body && el.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]') !== null;
    return inField ? el.matches(INPUTS) : activeInput() !== null;
  };

  /** the pieces of the dictation being recognised, in the order spoken */
  let queue: Promise<void> = Promise.resolve();
  /** a new dictation, or a cancelled one: the texts of older pieces no longer come in */
  let generation = 0;
  let pauses: PauseState = pausesFrom(0);
  /** a piece was cut and sent: the dictation is in pieces */
  let pieces = 0;
  let meter: ReturnType<typeof setInterval> | null = null;
  /** the piece being cut: the recorder ends it before it stops */
  let cutting: Promise<unknown> = Promise.resolve();

  const stopMeter = (): void => {
    if (meter !== null) {
      clearInterval(meter);
      meter = null;
    }
  };

  /** Recognises a piece after those before it and puts its text in; the person sees a failure, the rest goes on. */
  function recognise(piece: Promise<Recording | null>): void {
    const to = deliver;
    const before = current;
    const gen = generation;
    queue = queue.then(async () => {
      const recording = await piece;
      if (recording === null || to === null || gen !== generation) {
        return;
      }
      const text = await session.dictate(recording.blob, recording.type);
      if (gen !== generation) {
        return;
      }
      if (text === null) {
        problem.value = session.error.value !== '' ? session.error.value : t('dictation.failed');
      } else if (text.trim() !== '') {
        joined(to, before, text.trim());
      } else if (pieces === 0) {
        problem.value = t('dictation.empty');
      }
    });
  }

  /** Reads the loudness and cuts a piece at a pause of speech. */
  function listen(): void {
    stopMeter();
    if (recorder.split === undefined || recorder.level === undefined) {
      return;
    }
    pauses = pausesFrom(performance.now());
    meter = setInterval(() => {
      const level = recorder.level?.();
      if (level === null || level === undefined || phase.value !== 'recording') {
        return;
      }
      const step = pauseStep(pauses, performance.now(), level);
      pauses = step.state;
      if (step.cut) {
        pieces++;
        const piece = recorder.split!();
        cutting = piece;
        recognise(piece);
      }
    }, METER_MS);
  }

  async function start(): Promise<void> {
    const input = activeInput();
    deliver = input?.bind?.() ?? null;
    const el = document.activeElement;
    current = el instanceof HTMLTextAreaElement && el.matches(INPUTS) ? () => el.value : () => '';
    problem.value = '';
    phase.value = 'recording';
    generation++;
    pieces = 0;
    await recorder.start();
    if (recorder.state.value === 'failed') {
      problem.value = t('voice.' + recorder.error.value);
      phase.value = 'idle';
      state = IDLE;
      return;
    }
    listen();
  }

  async function finish(): Promise<void> {
    stopMeter();
    // the piece being cut ends first: the last one follows it
    await cutting.catch(() => undefined);
    const last = recorder.stop();
    phase.value = 'recognising';
    // the tail after the last pause, without speech in it, is not worth a recognition
    if (pieces === 0 || spoke(pauses)) {
      recognise(last);
    }
    const gen = generation;
    await queue.catch(() => undefined);
    if (gen === generation) {
      phase.value = 'idle';
    }
  }

  function cancel(): void {
    stopMeter();
    generation++;
    recorder.cancel();
    phase.value = 'idle';
    deliver = null;
  }

  function apply(actions: readonly string[]): void {
    for (const a of actions) {
      if (a === 'eraseSpace') {
        eraseSpace();
      } else if (a === 'start') {
        void start();
      } else if (a === 'stop') {
        void finish();
      } else if (a === 'cancel') {
        cancel();
      }
    }
  }

  const onDown = (e: KeyboardEvent): void => {
    if (e.key !== ' ' && e.code !== 'Space') {
      if (state.phase === 'pressed') {
        // another key while the space bar is down: typing, not a hold
        state = IDLE;
      }
      return;
    }
    if (state.phase === 'idle' && !mayStart(e)) {
      return;
    }
    const step = holdStep(state, { type: 'down', at: e.timeStamp, repeat: e.repeat });
    state = step.state;
    if (step.swallow) {
      e.preventDefault();
      e.stopPropagation();
    }
    apply(step.actions);
  };
  const onUp = (e: KeyboardEvent): void => {
    if ((e.key !== ' ' && e.code !== 'Space') || state.phase === 'idle') {
      return;
    }
    const step = holdStep(state, { type: 'up', at: e.timeStamp });
    state = step.state;
    if (step.swallow) {
      e.preventDefault();
    }
    apply(step.actions);
  };
  const onBlur = (): void => {
    const step = holdStep(state, { type: 'blur', at: performance.now() });
    state = step.state;
    apply(step.actions);
  };
  // a system that sends no repeats of a held key: the hold is noticed by time as well
  let timer: ReturnType<typeof setInterval> | null = setInterval(() => {
    if (state.phase === 'pressed' && performance.now() - state.since >= HOLD_MS) {
      onDown(new KeyboardEvent('keydown', { key: ' ', code: 'Space', repeat: true }));
    }
  }, 100);

  window.addEventListener('keydown', onDown, true);
  window.addEventListener('keyup', onUp, true);
  window.addEventListener('blur', onBlur);
  const stop = (): void => {
    window.removeEventListener('keydown', onDown, true);
    window.removeEventListener('keyup', onUp, true);
    window.removeEventListener('blur', onBlur);
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
    cancel();
  };
  onUnmounted(stop);
  return { available, why, phase, seconds: recorder.seconds, problem, stop };
}
