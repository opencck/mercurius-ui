// Dictation by holding the space bar: while the switch in the header is on, holding the space bar in the input of a chat
// or a console (or with the focus on no field) records the voice, and the words come into the input where it started —
// the person reads and sends them. Fast typing is never touched (hold.ts); a field that is not an input of a chat (the
// search, a dialog) keeps its space bar. There are two ways, by what the agent has. With a model that recognises a
// stream the sound goes to it as it is spoken and the text grows in the input while the person speaks. Without one the
// whole recording goes when the space bar is let go, and its text comes at once. The recording is made in both: a
// stream that does not open, breaks or gives no text is made good by the recording, nothing said is lost.
// spec: brief/client-app.md#потоковая-диктовка (main repository)
// spec: brief/client-app.md#диктовка-удержанием-пробела (main repository)
// spec: brief/client-app.md#выбор-модели-диктовки (main repository) — the model the device chose: a stream or a
//      recording of it; a stream that breaks goes on as a recording of the agent's choice; a model of this computer that
//      fails is never replaced by the server without the person's word
import type { DictationChoice, LocalDictation } from './dictation-models.js';
import { computed, onUnmounted, ref, type ComputedRef, type Ref } from 'vue';
import { t } from '../i18n.js';
import { HOLD_MS, holdStep, IDLE, type HoldState } from './hold.js';
import { joinBytes, Pcm16k, toBase64 } from './pcm.js';
import { canRecord, createRecorder, type Recorder } from './recorder.js';
import type { Session, SpeechStreamLink } from './session.js';
import { activeInput } from './type-focus.js';

export type DictationPhase = 'idle' | 'recording' | 'recognising';
/** stream — the text comes while the person speaks; whole — after the space bar is let go */
export type DictationMode = 'stream' | 'whole';

export interface Dictation {
  /** the server recognises dictation and this device records sound */
  readonly available: ComputedRef<boolean>;
  /** why it is not available, for the switch; '' — it is */
  readonly why: ComputedRef<string>;
  /** how a dictation started now would go */
  readonly mode: ComputedRef<DictationMode>;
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

/** how often the sound of a stream goes to the server */
const STREAM_MS = 250;
/** the largest piece of a stream the server takes: two seconds of 16 kHz PCM */
const STREAM_PIECE = 64000;
/** the sound kept while a stream opens: ten seconds, a stream that takes longer is not waited for */
const PENDING_MAX = 320000;
/** how often the app asks again whether the agent takes a stream: a service that came up or fell changes the way */
const FEATURES_MS = 60000;

export function useDictation(
  session: Session,
  enabled: () => boolean,
  recorder: Recorder = createRecorder(() => undefined),
  recordable: () => boolean = canRecord,
  choice: () => DictationChoice = () => ({ kind: 'default' }),
  local: LocalDictation | null = null,
): Dictation {
  const phase = ref<DictationPhase>('idle');
  const problem = ref('');
  const isLocal = (): boolean => (choice().kind === 'local' && local !== null) || choice().kind === 'local-missing';
  const available = computed(() => (session.has('dictation') || isLocal()) && recordable());
  const why = computed(() => (!session.has('dictation') && !isLocal() ? t('dictation.noSpeech') : !recordable() ? t('voice.unavailable') : ''));
  const mode = computed<DictationMode>(() => {
    const c = choice();
    if (recorder.samples === undefined) {
      return 'whole';
    }
    if (c.kind === 'local' && local !== null) {
      return 'stream';
    }
    if (c.kind === 'server') {
      return c.stream ? 'stream' : 'whole';
    }
    return session.has('dictation.stream') ? 'stream' : 'whole';
  });
  /** the choice the dictation under way started with */
  let current: DictationChoice = { kind: 'default' };
  /** the stream of this computer while it opens: a short dictation waits for it instead of losing its sound */
  let localOpening: Promise<SpeechStreamLink | null> | null = null;
  /** a stream of the server was tried for this dictation */
  let streamTried = false;
  let state: HoldState = IDLE;
  /** puts the words of this dictation after what was in its input: bound to its chat when it started */
  let write: ((said: string) => void) | null = null;

  const mayStart = (e: KeyboardEvent): boolean => {
    if (!enabled() || !available.value || phase.value === 'recognising' || isDialogOpen() || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.isComposing) {
      return false;
    }
    const el = document.activeElement;
    const inField = el !== null && el !== document.body && el.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]') !== null;
    return inField ? el.matches(INPUTS) : activeInput() !== null;
  };

  /** a new dictation, or a cancelled one: what an older one still waits for no longer comes in */
  let generation = 0;
  let offSamples: (() => void) | null = null;
  /** the stream of the dictation, while it works */
  let link: SpeechStreamLink | null = null;
  /** the sound of the microphone not yet sent */
  let pending: Uint8Array[] = [];
  let pendingBytes = 0;
  let pump: ReturnType<typeof setInterval> | null = null;
  let sending: Promise<void> = Promise.resolve();

  const stopPump = (): void => {
    if (pump !== null) {
      clearInterval(pump);
      pump = null;
    }
  };

  /** The stream takes no more sound: what is in the input stays, the recording gives the rest. */
  function endStream(): void {
    stopPump();
    offSamples?.();
    offSamples = null;
    pending = [];
    pendingBytes = 0;
  }

  /** The stream broke: the dictation goes on as a recording. */
  function streamBroke(): void {
    link?.cancel();
    link = null;
    endStream();
    // the agent may have lost the model of the stream: the switch shows the way the next dictation goes
    void session.refreshFeatures();
  }

  /** Sends the sound gathered so far, after what was sent before; the answer is the text heard so far. */
  function flush(): Promise<void> {
    sending = sending.then(async () => {
      if (link === null || pending.length === 0) {
        return;
      }
      const gen = generation;
      const bytes = joinBytes(pending);
      pending = [];
      pendingBytes = 0;
      for (let at = 0; at < bytes.length && link !== null; at += STREAM_PIECE) {
        const text = await link.send(toBase64(bytes.subarray(at, at + STREAM_PIECE)));
        if (gen !== generation) {
          return;
        }
        if (text === null) {
          streamBroke();
          return;
        }
        if (text.trim() !== '') {
          write?.(text.trim());
        }
      }
    });
    return sending;
  }

  async function start(): Promise<void> {
    write = activeInput()?.live?.() ?? null;
    problem.value = '';
    phase.value = 'recording';
    generation++;
    const gen = generation;
    pending = [];
    pendingBytes = 0;
    current = choice();
    localOpening = null;
    // the agent's choice meant the model of this computer, but it cannot take the sound here: the server's choice
    if (current.kind === 'local' && current.auto === true && (local === null || recorder.samples === undefined)) {
      current = { kind: 'default' };
    }
    // a model of this computer that is not there, or no samples to give it: the sound does not go anywhere else
    if (current.kind === 'local-missing' || (current.kind === 'local' && (local === null || recorder.samples === undefined))) {
      problem.value = t('dictation.localFailed');
      phase.value = 'idle';
      state = IDLE;
      return;
    }
    const streamed = mode.value === 'stream' && recorder.samples !== undefined;
    streamTried = streamed && current.kind !== 'local';
    if (streamed && recorder.samples !== undefined) {
      let pcm: Pcm16k | null = null;
      // the sound is kept from the first sample: the stream hears the start of the speech when it opens
      offSamples = recorder.samples((samples, rate) => {
        pcm ??= new Pcm16k(rate);
        const bytes = pcm.push(samples);
        if (pendingBytes + bytes.length <= PENDING_MAX) {
          pending.push(bytes);
          pendingBytes += bytes.length;
        }
      });
    }
    const opening = current.kind === 'local' && local !== null
      ? (localOpening = local.open(current.id).catch(() => null))
      : streamed
        ? session.openSpeechStream(current.kind === 'server' ? current.id : undefined)
        : Promise.resolve(null);
    await recorder.start();
    if (recorder.state.value === 'failed') {
      endStream();
      void opening.then(l => l?.cancel());
      problem.value = t('voice.' + recorder.error.value);
      phase.value = 'idle';
      state = IDLE;
      return;
    }
    const opened = await opening;
    if (gen !== generation || phase.value !== 'recording') {
      // a stream of this computer the dictation still waits for at its end belongs to finish()
      if (!(gen === generation && current.kind === 'local')) {
        opened?.cancel();
      }
      return;
    }
    if (opened === null) {
      endStream();
      if (streamed) {
        void session.refreshFeatures();
      }
      return;
    }
    link = opened;
    pump = setInterval(() => void flush(), STREAM_MS);
  }

  async function finish(): Promise<void> {
    if (link === null && current.kind === 'local' && localOpening !== null) {
      // let go before the companion answered: its stream still gets the sound kept since the start
      phase.value = 'recognising';
      const gen = generation;
      const opened = await localOpening;
      if (gen !== generation) {
        opened?.cancel();
        return;
      }
      link = opened;
    }
    stopPump();
    if (link !== null) {
      await flush();
    }
    const streaming = link;
    link = null;
    endStream();
    const recording = recorder.stop();
    phase.value = 'recognising';
    const to = write;
    const gen = generation;
    let text = streaming === null ? null : await streaming.close();
    if (gen !== generation) {
      return;
    }
    if (text === null && current.kind === 'local' && current.auto !== true) {
      // the model of this computer chosen by the person gave nothing: the sound is not sent to the server without
      // their word; a model taken for the agent's choice falls back to the server below
      void recording.catch(() => undefined);
      problem.value = t('dictation.localFailed');
      phase.value = 'idle';
      return;
    }
    if (text === null) {
      // no stream, or it gave no text: the whole recording is recognised — by the model chosen when it takes a
      // recording, by the agent's choice when a stream broke
      const sound = await recording.catch(() => null);
      if (gen !== generation) {
        return;
      }
      // the model chosen, unless its stream was tried and failed: then the agent's choice
      const model = current.kind === 'server' && (!current.stream || !streamTried) ? current.id : undefined;
      text = sound === null ? null : await session.dictate(sound.blob, sound.type, model);
      if (gen !== generation) {
        return;
      }
      if (text === null) {
        // what the stream heard before it broke stays in the input; a recording that gave no sound asked the agent
        // nothing, so the agent's last error is not about it
        problem.value = sound !== null && session.error.value !== '' ? session.error.value : t('dictation.failed');
        phase.value = 'idle';
        return;
      }
    } else {
      void recording.catch(() => undefined);
    }
    to?.(text.trim());
    if (text.trim() === '') {
      problem.value = t('dictation.empty');
    }
    phase.value = 'idle';
  }

  function cancel(): void {
    const dictating = phase.value !== 'idle';
    link?.cancel();
    link = null;
    endStream();
    generation++;
    recorder.cancel();
    if (dictating) {
      // a dictation that is dropped leaves nothing of itself in the input
      write?.('');
    }
    phase.value = 'idle';
    write = null;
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
  // while the voice input is on, the way of the next dictation follows the agent; while the agent recognises no
  // speech the switch waits for it to start, whether it is on or not
  let asking: ReturnType<typeof setInterval> | null = setInterval(() => {
    if (phase.value === 'idle' && recordable() && (enabled() || !session.has('dictation'))) {
      void session.refreshFeatures();
    }
  }, FEATURES_MS);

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
    if (asking !== null) {
      clearInterval(asking);
      asking = null;
    }
    cancel();
  };
  onUnmounted(stop);
  return { available, why, mode, phase, seconds: recorder.seconds, problem, stop };
}
