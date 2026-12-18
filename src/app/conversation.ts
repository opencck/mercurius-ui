// A live conversation with the agent in a chat: the microphone stays on, its sound goes to the server by pieces, the
// server cuts it into utterances and puts each into the chat as the person's message; the agent answers in its
// ordinary run, and its answers come into the feed. While the agent has a model of speech synthesis and the person
// turned the voice on, each new answer is also said aloud; the person speaking over it stops it. Without that model the
// answers stay text — in the feed and in the bar of the conversation. The microphone is visible all the time the
// conversation lasts (the bar with the red dot); it is turned off at the end, when the chat changes and when the page
// is closed.
// spec: brief/client-app.md#живой-разговор (main repository)
// ref: references/hermes-agent/tools/voice_mode.py@e96221fa:L486-L540 — the microphone kept open, pieces sent as they
//      come; the pause and the end of an utterance are the server's here
import { computed, getCurrentScope, onScopeDispose, ref, watch, type ComputedRef, type Ref } from 'vue';
import { t } from '../i18n.js';
import { liveStream, own } from '../state/index.js';
import { joinBytes, Pcm16k, toBase64 } from './pcm.js';
import { canRecord, createRecorder, type Recorder } from './recorder.js';
import type { ConversationLink, Session } from './session.js';

export type ConversationPhase = 'idle' | 'starting' | 'listening';

export interface Conversation {
  /** the agent holds conversations and this device records */
  readonly available: ComputedRef<boolean>;
  readonly phase: Ref<ConversationPhase>;
  /** the utterance heard so far */
  readonly heard: Ref<string>;
  /** the last answer of the agent in this conversation */
  readonly answer: Ref<string>;
  /** the answers are said aloud (`conversation.voice`) */
  readonly voice: Ref<boolean>;
  readonly canVoice: ComputedRef<boolean>;
  readonly speaking: Ref<boolean>;
  readonly seconds: Ref<number>;
  readonly problem: Ref<string>;
  start(): Promise<void>;
  stop(): Promise<void>;
}

/** the longest conversation, as the server's */
const MAX_SECONDS = 7200;
/** how often the sound goes to the server */
const SEND_MS = 250;
/** the largest piece the server takes: two seconds of 16 kHz PCM */
const PIECE = 64000;
/** sound kept while a piece is on its way: ten seconds, a server that slow is not waited for */
const PENDING_MAX = 320000;
/** the level of the microphone (0…1) that means the person speaks over an answer said aloud */
const OVER = 0.06;

export interface ConversationEnv {
  recorder: Recorder;
  recordable: () => boolean;
  /** plays a sound; the result stops it */
  play(audio: string, type: string, ended: () => void): () => void;
  /** what the device chose for its conversations: the voices told apart, the voice of the answers */
  options: () => { speakers?: boolean; voice?: string };
}

/** The bytes of base64 as a sound of its type. */
export function soundBlob(audio: string, type: string): Blob {
  const raw = atob(audio);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    bytes[i] = raw.charCodeAt(i);
  }
  return new Blob([bytes], { type });
}

/**
 * Plays an answer from a `blob:` address: the policy of the page takes sound from itself and from `blob:` only
 * (`media-src 'self' blob:`), a `data:` address is refused and nothing is heard. The address is let go at the end.
 */
function playIt(audio: string, type: string, ended: () => void): () => void {
  const url = URL.createObjectURL(soundBlob(audio, type));
  const el = new Audio(url);
  let done = false;
  const finish = (): void => {
    if (!done) {
      done = true;
      URL.revokeObjectURL(url);
      ended();
    }
  };
  el.addEventListener('ended', finish);
  el.addEventListener('error', finish);
  void el.play().catch(finish);
  return () => {
    el.pause();
    el.removeAttribute('src');
    if (!done) {
      done = true;
      URL.revokeObjectURL(url);
    }
  };
}

export function useConversation(session: Session, chat: () => string, env: Partial<ConversationEnv> = {}): Conversation {
  // the samples only, for as long as a conversation may last; the speakers' echo is taken away by the browser
  const recorder = env.recorder ?? createRecorder(() => void stop(), undefined, { samplesOnly: true, maxSeconds: MAX_SECONDS });
  const recordable = env.recordable ?? canRecord;
  const play = env.play ?? playIt;
  const phase = ref<ConversationPhase>('idle');
  const heard = ref('');
  const answer = ref('');
  const voice = ref(false);
  const speaking = ref(false);
  const problem = ref('');
  const available = computed(() => session.has('conversation') && recordable() && recorder.samples !== undefined);
  const canVoice = computed(() => session.has('conversation.voice'));

  let link: ConversationLink | null = null;
  let room = '';
  let pending: Uint8Array[] = [];
  let pendingBytes = 0;
  let pump: ReturnType<typeof setInterval> | null = null;
  let offSamples: (() => void) | null = null;
  let sending: Promise<void> = Promise.resolve();
  let stopPlaying: (() => void) | null = null;
  /** the answers already in the chat when the conversation started, and those said since */
  let known = new Set<string>();
  let loudFor = 0;

  const messages = (): readonly { id: string; author: string; text: string }[] =>
    own(session.agent.value.conversations, room)?.messages ?? [];

  function quiet(): void {
    stopPlaying?.();
    stopPlaying = null;
    speaking.value = false;
  }

  async function say(text: string): Promise<void> {
    if (!voice.value || link === null || text.trim() === '') {
      return;
    }
    const sound = await link.speak(text.slice(0, 1500));
    if (sound === null || link === null || phase.value !== 'listening') {
      return;
    }
    quiet();
    speaking.value = true;
    loudFor = 0;
    stopPlaying = play(sound.audio, sound.type, () => {
      speaking.value = false;
      stopPlaying = null;
    });
  }

  // the answers of the agent while the conversation lasts: shown in its bar as they grow, said aloud once whole
  // (the run streams no more) when the voice is on
  const streaming = (): boolean => {
    const c = own(session.agent.value.conversations, room);
    return c !== undefined && liveStream(c) !== null;
  };
  watch(() => [messages().map(m => m.id + ':' + m.text.length).join(','), streaming()], () => {
    if (phase.value !== 'listening') {
      return;
    }
    for (const m of messages()) {
      if (m.author !== 'bot' || known.has(m.id)) {
        continue;
      }
      answer.value = m.text;
      if (!streaming() && m.text.trim() !== '') {
        known.add(m.id);
        void say(m.text);
      }
    }
  });

  function flush(): Promise<void> {
    sending = sending.then(async () => {
      if (link === null || pending.length === 0) {
        return;
      }
      const bytes = joinBytes(pending);
      pending = [];
      pendingBytes = 0;
      for (let at = 0; at < bytes.length && link !== null; at += PIECE) {
        const got = await link.send(toBase64(bytes.subarray(at, at + PIECE)));
        if (got === null || !got.open) {
          await end(got === null ? t('conversation.lost') : '');
          return;
        }
        heard.value = got.text;
      }
    });
    return sending;
  }

  async function start(): Promise<void> {
    if (phase.value !== 'idle' || !available.value || recorder.samples === undefined) {
      return;
    }
    problem.value = '';
    phase.value = 'starting';
    room = chat();
    known = new Set(messages().filter(m => m.author === 'bot').map(m => m.id));
    answer.value = '';
    let pcm: Pcm16k | null = null;
    offSamples = recorder.samples((samples, rate) => {
      if (speaking.value) {
        // an answer is said aloud: its sound is not sent; the person speaking over it stops it
        let sum = 0;
        for (const v of samples) {
          sum += v * v;
        }
        loudFor = Math.sqrt(sum / Math.max(1, samples.length)) >= OVER ? loudFor + samples.length / rate : 0;
        if (loudFor < 0.4) {
          return;
        }
        // the person speaks over the answer: it stops, and what they say goes from here
        quiet();
      }
      pcm ??= new Pcm16k(rate);
      const bytes = pcm.push(samples);
      if (pendingBytes + bytes.length <= PENDING_MAX) {
        pending.push(bytes);
        pendingBytes += bytes.length;
      }
    });
    const opening = session.openConversation(room, env.options?.() ?? {});
    await recorder.start();
    if (recorder.state.value === 'failed') {
      problem.value = t('voice.' + recorder.error.value);
      void opening.then(l => l?.close());
      cleanup();
      return;
    }
    link = await opening;
    if (link === null) {
      problem.value = session.error.value !== '' ? session.error.value : t('conversation.failed');
      recorder.cancel();
      cleanup();
      return;
    }
    if (phase.value !== 'starting') {
      void link.close();
      link = null;
      return;
    }
    phase.value = 'listening';
    pump = setInterval(() => void flush(), SEND_MS);
  }

  function cleanup(): void {
    if (pump !== null) {
      clearInterval(pump);
      pump = null;
    }
    offSamples?.();
    offSamples = null;
    pending = [];
    pendingBytes = 0;
    quiet();
    heard.value = '';
    phase.value = 'idle';
  }

  async function end(why: string): Promise<void> {
    const l = link;
    link = null;
    recorder.cancel();
    cleanup();
    problem.value = why;
    await l?.close();
  }

  async function stop(): Promise<void> {
    if (phase.value === 'idle') {
      return;
    }
    if (pump !== null) {
      clearInterval(pump);
      pump = null;
    }
    // what was said last still goes: the server puts the utterance under way into the chat
    await flush();
    await end('');
  }

  watch(chat, () => void stop());
  // the microphone never outlives the view that shows it is on
  if (getCurrentScope() !== undefined) {
    onScopeDispose(() => void end(''));
  }

  return { available, phase, heard, answer, voice, canVoice, speaking, seconds: recorder.seconds, problem, start, stop };
}
