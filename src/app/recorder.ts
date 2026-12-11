// Recording a voice message in the app: the microphone only after the person pressed the button (the browser, the
// Mini App or the main process of the desktop asks them), a bound on the length, cancel without a trace. The sound
// goes as a file of the message, marked as a voice: the agent hears it as the member's words.
// spec: brief/client-app.md#голос-в-клиентском-приложении (main repository)
import { ref, type Ref } from 'vue';
import { systemClock, type Clock } from '../protocol/index.js';

/** the longest voice message; the recording stops by itself there */
export const MAX_VOICE_SECONDS = 300;
/** formats in the order they are tried; the agent recognizes each of them */
const FORMATS = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4'];

export type Recording = { blob: Blob; type: string; duration: number; name: string };
export type RecorderState = 'idle' | 'asking' | 'recording' | 'failed';

type MediaRecorderLike = {
  state: string;
  mimeType: string;
  start(timeslice?: number): void;
  stop(): void;
  addEventListener(type: 'dataavailable', fn: (e: { data: Blob }) => void): void;
  addEventListener(type: 'stop', fn: () => void): void;
};
type RecorderClass = { new (stream: MediaStream, options?: { mimeType?: string }): MediaRecorderLike; isTypeSupported(type: string): boolean };

export interface RecorderEnv {
  media: { getUserMedia(c: { audio: boolean }): Promise<MediaStream> } | undefined;
  Recorder: RecorderClass | undefined;
  now: () => number;
  clock: Clock;
}

const browserEnv = (): RecorderEnv => ({
  media: globalThis.navigator?.mediaDevices,
  Recorder: (globalThis as { MediaRecorder?: RecorderClass }).MediaRecorder,
  now: () => Date.now(),
  clock: systemClock,
});

/** Whether this carrier can record at all (a microphone API and MediaRecorder). */
export const canRecord = (env: Pick<RecorderEnv, 'media' | 'Recorder'> = browserEnv()): boolean =>
  typeof env.media?.getUserMedia === 'function' && env.Recorder !== undefined;

export interface Recorder {
  readonly state: Ref<RecorderState>;
  /** seconds recorded so far */
  readonly seconds: Ref<number>;
  /** why it failed: `denied` (no microphone allowed), `unavailable` */
  readonly error: Ref<string>;
  start(): Promise<void>;
  /** Stops and gives the sound; null — nothing was recorded. */
  stop(): Promise<Recording | null>;
  /** Stops and throws the sound away. */
  cancel(): void;
}

/**
 * The recorder of one composer. `onLimit` gets the recording when it reached the longest length and stopped by itself.
 */
export function createRecorder(onLimit: (r: Recording) => void, env: RecorderEnv = browserEnv()): Recorder {
  const state = ref<RecorderState>('idle');
  const seconds = ref(0);
  const error = ref('');
  let rec: MediaRecorderLike | null = null;
  let stream: MediaStream | null = null;
  let chunks: Blob[] = [];
  let began = 0;
  let tick: (() => void) | null = null;
  let finished: ((r: Recording | null) => void) | null = null;
  let keep = true;

  const release = (): void => {
    tick?.();
    tick = null;
    stream?.getTracks().forEach(t => t.stop());
    stream = null;
    rec = null;
  };

  const schedule = (): void => {
    tick = env.clock.later(1000, () => {
      seconds.value = Math.floor((env.now() - began) / 1000);
      if (seconds.value >= MAX_VOICE_SECONDS) {
        void stop().then(r => {
          if (r !== null) {
            onLimit(r);
          }
        });
        return;
      }
      schedule();
    });
  };

  function stop(): Promise<Recording | null> {
    const current = rec;
    if (current === null || current.state === 'inactive') {
      release();
      state.value = 'idle';
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      finished = resolve;
      current.stop();
    });
  }

  return {
    state,
    seconds,
    error,
    async start() {
      if (state.value === 'recording' || state.value === 'asking') {
        return;
      }
      error.value = '';
      if (!canRecord(env)) {
        state.value = 'failed';
        error.value = 'unavailable';
        return;
      }
      state.value = 'asking';
      try {
        stream = await env.media!.getUserMedia({ audio: true });
      } catch {
        state.value = 'failed';
        error.value = 'denied';
        return;
      }
      const Recorder = env.Recorder!;
      const type = FORMATS.find(f => Recorder.isTypeSupported(f));
      const r = new Recorder(stream, type === undefined ? undefined : { mimeType: type });
      chunks = [];
      keep = true;
      r.addEventListener('dataavailable', (e) => {
        if (e.data.size > 0) {
          chunks.push(e.data);
        }
      });
      r.addEventListener('stop', () => {
        const duration = Math.max(1, Math.round((env.now() - began) / 1000));
        const blobType = (r.mimeType || type || 'audio/webm').split(';')[0]!;
        const blob = new Blob(chunks, { type: blobType });
        chunks = [];
        release();
        state.value = 'idle';
        const ext = blobType === 'audio/ogg' ? 'ogg' : blobType === 'audio/mp4' ? 'm4a' : 'webm';
        const done = finished;
        finished = null;
        done?.(keep && blob.size > 0 ? { blob, type: blobType, duration, name: `voice-${new Date(began).toISOString().replace(/[:.]/g, '-')}.${ext}` } : null);
      });
      rec = r;
      began = env.now();
      seconds.value = 0;
      r.start(1000);
      state.value = 'recording';
      schedule();
    },
    stop,
    cancel() {
      keep = false;
      void stop();
    },
  };
}
