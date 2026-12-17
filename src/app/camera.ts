// A photo or a video from the camera of the device, taken in the input: the camera only after the person pressed its
// button (the browser or the main process of the desktop asks them), a preview, the choice of the camera, a photo as
// JPEG, a video with its sound up to a minute that stops by itself, "retake", "send" and "cancel" without a trace. The
// camera goes off right after the shot, on cancel and when the window is left. What was taken goes as an ordinary file
// of the message.
// spec: brief/client-app.md#фото-и-видео-с-камеры (main repository)
import { ref, shallowRef, type Ref, type ShallowRef } from 'vue';
import { systemClock, type Clock } from '../protocol/index.js';

/** the longest video; the recording stops by itself there */
export const MAX_VIDEO_SECONDS = 60;
/** the bitrate of a video of the camera */
const VIDEO_BITS = 1_500_000;
/** formats in the order they are tried */
const FORMATS = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];

export type CameraState = 'idle' | 'asking' | 'preview' | 'recording' | 'taken' | 'failed';
export type Shot = { blob: Blob; type: string; name: string; kind: 'photo' | 'video'; duration?: number };
export type CameraDevice = { id: string; label: string };

type MediaRecorderLike = {
  state: string;
  mimeType: string;
  start(timeslice?: number): void;
  stop(): void;
  addEventListener(type: 'dataavailable', fn: (e: { data: Blob }) => void): void;
  addEventListener(type: 'stop', fn: () => void): void;
};
type RecorderClass = { new (stream: MediaStream, options?: { mimeType?: string; videoBitsPerSecond?: number }): MediaRecorderLike; isTypeSupported(type: string): boolean };

export interface CameraEnv {
  media:
    | {
        getUserMedia(c: MediaStreamConstraints): Promise<MediaStream>;
        enumerateDevices?(): Promise<{ kind: string; deviceId: string; label: string }[]>;
      }
    | undefined;
  Recorder: RecorderClass | undefined;
  /** a frame of the preview as JPEG; null — it could not be drawn */
  frame(video: HTMLVideoElement): Promise<Blob | null>;
  now: () => number;
  clock: Clock;
}

function drawFrame(video: HTMLVideoElement): Promise<Blob | null> {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (w === 0 || h === 0) {
    return Promise.resolve(null);
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  if (g === null) {
    return Promise.resolve(null);
  }
  g.drawImage(video, 0, 0, w, h);
  return new Promise(resolve => canvas.toBlob(b => resolve(b), 'image/jpeg', 0.9));
}

const browserEnv = (): CameraEnv => ({
  media: globalThis.navigator?.mediaDevices,
  Recorder: (globalThis as { MediaRecorder?: RecorderClass }).MediaRecorder,
  frame: drawFrame,
  now: () => Date.now(),
  clock: systemClock,
});

/** Whether this carrier can take a photo or a video at all (a camera API and MediaRecorder). */
export const canCapture = (env: Pick<CameraEnv, 'media' | 'Recorder'> = browserEnv()): boolean =>
  typeof env.media?.getUserMedia === 'function' && env.Recorder !== undefined;

export interface Camera {
  readonly state: Ref<CameraState>;
  /** why it failed: `denied`, `unavailable` (no camera), `failed` */
  readonly error: Ref<string>;
  /** the stream of the preview while the camera is on */
  readonly stream: ShallowRef<MediaStream | null>;
  readonly devices: Ref<CameraDevice[]>;
  /** the chosen camera; '' — the one the system gives */
  readonly device: Ref<string>;
  readonly seconds: Ref<number>;
  readonly shot: ShallowRef<Shot | null>;
  /** Turns the camera on (again), the chosen one or `device`. */
  open(device?: string): Promise<void>;
  photo(video: HTMLVideoElement): Promise<void>;
  startVideo(): void;
  stopVideo(): void;
  /** Drops the shot and turns the camera on again. */
  retake(): Promise<void>;
  /** Turns the camera off and forgets everything. */
  close(): void;
}

const stamp = (at: number): string => new Date(at).toISOString().replace(/[:.]/g, '-');

export function createCamera(env: CameraEnv = browserEnv()): Camera {
  const state = ref<CameraState>('idle');
  const error = ref('');
  const stream = shallowRef<MediaStream | null>(null);
  const devices = ref<CameraDevice[]>([]);
  const device = ref('');
  const seconds = ref(0);
  const shot = shallowRef<Shot | null>(null);
  let rec: MediaRecorderLike | null = null;
  let chunks: Blob[] = [];
  let began = 0;
  let tick: (() => void) | null = null;
  /** a newer open or a close: what an older one waits for is dropped */
  let generation = 0;

  const off = (): void => {
    tick?.();
    tick = null;
    stream.value?.getTracks().forEach(t => t.stop());
    stream.value = null;
  };

  async function open(chosen?: string): Promise<void> {
    if (chosen !== undefined) {
      device.value = chosen;
    }
    off();
    shot.value = null;
    error.value = '';
    if (!canCapture(env)) {
      state.value = 'failed';
      error.value = 'unavailable';
      return;
    }
    const gen = ++generation;
    state.value = 'asking';
    let s: MediaStream;
    const video = device.value === '' ? true : { deviceId: { exact: device.value } };
    try {
      s = await env.media!.getUserMedia({ video, audio: true }).catch(async (e: unknown) => {
        // no microphone (or it is refused): the camera alone, a video without its sound
        const name = (e as { name?: string }).name;
        if (name === 'NotFoundError' || name === 'NotAllowedError' || name === 'NotReadableError') {
          return env.media!.getUserMedia({ video, audio: false });
        }
        throw e;
      });
    } catch (e) {
      if (gen !== generation) {
        return;
      }
      const name = (e as { name?: string }).name;
      state.value = 'failed';
      error.value = name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'unavailable' : 'failed';
      return;
    }
    if (gen !== generation) {
      // closed while the person was asked
      s.getTracks().forEach(t => t.stop());
      return;
    }
    stream.value = s;
    state.value = 'preview';
    // the names of the cameras are known only once one was allowed
    const all = await env.media!.enumerateDevices?.().catch(() => []) ?? [];
    devices.value = all.filter(d => d.kind === 'videoinput' && d.deviceId !== '').slice(0, 10).map((d, i) => ({ id: d.deviceId, label: d.label === '' ? `${i + 1}` : d.label.slice(0, 80) }));
  }

  async function photo(video: HTMLVideoElement): Promise<void> {
    if (state.value !== 'preview') {
      return;
    }
    const gen = generation;
    const blob = await env.frame(video);
    if (gen !== generation) {
      return;
    }
    off();
    if (blob === null) {
      state.value = 'failed';
      error.value = 'failed';
      return;
    }
    shot.value = { blob, type: 'image/jpeg', name: `photo-${stamp(env.now())}.jpg`, kind: 'photo' };
    state.value = 'taken';
  }

  function startVideo(): void {
    const s = stream.value;
    if (state.value !== 'preview' || s === null || env.Recorder === undefined) {
      return;
    }
    const Recorder = env.Recorder;
    const type = FORMATS.find(f => Recorder.isTypeSupported(f));
    // about 11 MB a minute: a whole minute stays an ordinary file of a message
    const r = new Recorder(s, { ...(type === undefined ? {} : { mimeType: type }), videoBitsPerSecond: VIDEO_BITS });
    chunks = [];
    began = env.now();
    const gen = generation;
    r.addEventListener('dataavailable', (e) => {
      if (e.data.size > 0) {
        chunks.push(e.data);
      }
    });
    r.addEventListener('stop', () => {
      off();
      rec = null;
      if (gen !== generation) {
        chunks = [];
        return;
      }
      const blobType = (r.mimeType || type || 'video/webm').split(';')[0]!;
      const blob = new Blob(chunks, { type: blobType });
      chunks = [];
      if (blob.size === 0) {
        state.value = 'failed';
        error.value = 'failed';
        return;
      }
      const duration = Math.min(MAX_VIDEO_SECONDS, Math.max(1, Math.round((env.now() - began) / 1000)));
      shot.value = { blob, type: blobType, name: `video-${stamp(began)}.${blobType === 'video/mp4' ? 'mp4' : 'webm'}`, kind: 'video', duration };
      state.value = 'taken';
    });
    rec = r;
    seconds.value = 0;
    state.value = 'recording';
    r.start(1000);
    const schedule = (): void => {
      tick = env.clock.later(1000, () => {
        seconds.value = Math.floor((env.now() - began) / 1000);
        if (seconds.value >= MAX_VIDEO_SECONDS) {
          stopVideo();
        } else {
          schedule();
        }
      });
    };
    schedule();
  }

  function stopVideo(): void {
    tick?.();
    tick = null;
    if (rec !== null && rec.state !== 'inactive') {
      rec.stop();
    }
  }

  function close(): void {
    generation++;
    if (rec !== null && rec.state !== 'inactive') {
      rec.stop();
    }
    rec = null;
    chunks = [];
    off();
    shot.value = null;
    seconds.value = 0;
    error.value = '';
    state.value = 'idle';
  }

  return { state, error, stream, devices, device, seconds, shot, open, photo, startVideo, stopVideo, retake: () => open(), close };
}
