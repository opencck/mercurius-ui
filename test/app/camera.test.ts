import { describe, expect, it, vi } from 'vitest';
import { canCapture, createCamera, MAX_VIDEO_SECONDS, type CameraEnv } from '../../src/app/camera.js';

/** a MediaRecorder that records one chunk of video */
class FakeRecorder {
  static isTypeSupported = (t: string): boolean => t === 'video/webm;codecs=vp8,opus';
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
    this.listeners.dataavailable?.forEach(fn => fn({ data: new Blob(['vp8'], { type: 'video/webm' }) }));
    this.listeners.stop?.forEach(fn => fn({ data: new Blob() }));
  }
  addEventListener(type: string, fn: (e: { data: Blob }) => void): void {
    (this.listeners[type] ??= []).push(fn);
  }
}

function env(o: { fail?: string; slow?: boolean } = {}) {
  let now = 1_000_000;
  const timers: { at: number; fn: () => void }[] = [];
  const stopped = vi.fn();
  const asked: MediaStreamConstraints[] = [];
  let answer: (() => void) | null = null;
  const stream = { getTracks: () => [{ stop: stopped }, { stop: stopped }] } as unknown as MediaStream;
  const e: CameraEnv = {
    media: {
      getUserMedia: (c) => {
        asked.push(c);
        if (o.fail !== undefined) {
          return Promise.reject(Object.assign(new Error('no'), { name: o.fail }));
        }
        return o.slow === true ? new Promise(res => { answer = () => res(stream); }) : Promise.resolve(stream);
      },
      enumerateDevices: () => Promise.resolve([
        { kind: 'audioinput', deviceId: 'm', label: 'Mic' },
        { kind: 'videoinput', deviceId: 'front', label: 'Front' },
        { kind: 'videoinput', deviceId: 'back', label: '' },
      ]),
    },
    Recorder: FakeRecorder,
    frame: () => Promise.resolve(new Blob(['jpeg'], { type: 'image/jpeg' })),
    now: () => now,
    clock: { later: (ms, fn) => { const t = { at: now + ms, fn }; timers.push(t); return () => timers.splice(timers.indexOf(t), 1); } },
  };
  return {
    e, stopped, asked, answer: () => answer?.(),
    advance(ms: number) {
      now += ms;
      for (const t of timers.filter(x => x.at <= now)) {
        timers.splice(timers.indexOf(t), 1);
        t.fn();
      }
    },
  };
}

const video = {} as HTMLVideoElement;

describe('the camera of the input', () => {
  it('takes a photo and turns the camera off at once', async () => {
    const x = env();
    const c = createCamera(x.e);
    await c.open();
    expect(c.state.value).toBe('preview');
    expect(x.asked[0]).toEqual({ video: true, audio: true });
    expect(c.devices.value).toEqual([{ id: 'front', label: 'Front' }, { id: 'back', label: '2' }]);
    await c.photo(video);
    expect(c.state.value).toBe('taken');
    expect(c.shot.value).toMatchObject({ kind: 'photo', type: 'image/jpeg' });
    expect(c.shot.value!.name).toMatch(/^photo-.*\.jpg$/);
    expect(x.stopped).toHaveBeenCalledTimes(2);
    expect(c.stream.value).toBeNull();
  });

  it('records a video with its length and stops by itself at the limit', async () => {
    const x = env();
    const c = createCamera(x.e);
    await c.open('back');
    expect(x.asked[0]).toEqual({ video: { deviceId: { exact: 'back' } }, audio: true });
    c.startVideo();
    expect(c.state.value).toBe('recording');
    for (let i = 0; i < MAX_VIDEO_SECONDS; i++) {
      x.advance(1000);
    }
    expect(c.state.value).toBe('taken');
    expect(c.shot.value).toMatchObject({ kind: 'video', type: 'video/webm', duration: MAX_VIDEO_SECONDS });
    expect(x.stopped).toHaveBeenCalled();
  });

  it('retakes, and cancels without a trace', async () => {
    const x = env();
    const c = createCamera(x.e);
    await c.open();
    c.startVideo();
    x.advance(3000);
    c.stopVideo();
    expect(c.shot.value?.duration).toBe(3);
    await c.retake();
    expect(c.shot.value).toBeNull();
    expect(c.state.value).toBe('preview');
    c.startVideo();
    c.close();
    expect(c.state.value).toBe('idle');
    expect(c.shot.value).toBeNull();
    expect(c.stream.value).toBeNull();
  });

  it('turns off a camera allowed after the window was closed', async () => {
    const x = env({ slow: true });
    const c = createCamera(x.e);
    const opening = c.open();
    c.close();
    x.answer();
    await opening;
    expect(x.stopped).toHaveBeenCalledTimes(2);
    expect(c.state.value).toBe('idle');
  });

  it('takes the camera alone when there is no microphone', async () => {
    const x = env();
    const asked: MediaStreamConstraints[] = [];
    const stream = { getTracks: () => [] } as unknown as MediaStream;
    const c = createCamera({ ...x.e, media: { getUserMedia: (k) => { asked.push(k); return k.audio === true ? Promise.reject(Object.assign(new Error('no'), { name: 'NotFoundError' })) : Promise.resolve(stream); } } });
    await c.open();
    expect(c.state.value).toBe('preview');
    expect(asked.map(k => k.audio)).toEqual([true, false]);
  });

  it('tells why there is no camera', async () => {
    const denied = createCamera(env({ fail: 'NotAllowedError' }).e);
    await denied.open();
    expect([denied.state.value, denied.error.value]).toEqual(['failed', 'denied']);
    const none = createCamera(env({ fail: 'NotFoundError' }).e);
    await none.open();
    expect(none.error.value).toBe('unavailable');
    expect(canCapture({ media: undefined, Recorder: FakeRecorder })).toBe(false);
  });
});
