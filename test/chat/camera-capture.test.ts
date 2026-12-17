import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { describe, expect, it, vi } from 'vitest';
import { createCamera, type CameraEnv } from '../../src/app/camera.js';
import CameraCapture from '../../src/chat/CameraCapture.vue';

function camera() {
  const stopped = vi.fn();
  const stream = { getTracks: () => [{ stop: stopped }] } as unknown as MediaStream;
  const env: CameraEnv = {
    media: { getUserMedia: () => Promise.resolve(stream), enumerateDevices: () => Promise.resolve([]) },
    Recorder: class {
      static isTypeSupported = (): boolean => false;
      state = 'inactive';
      mimeType = '';
      start(): void {}
      stop(): void {}
      addEventListener(): void {}
    },
    frame: () => Promise.resolve(new Blob(['jpeg'], { type: 'image/jpeg' })),
    now: () => 1_000_000,
    clock: { later: () => () => undefined },
  };
  return { c: createCamera(env), stopped };
}

describe('the window of a shot from the camera', () => {
  it('asks for the camera when it opens, takes a photo and gives it to the input', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const x = camera();
    const view = mount(CameraCapture, { props: { open: true, camera: x.c }, global: { plugins: [ui] }, attachTo: document.body });
    await flushPromises();
    expect(x.c.state.value).toBe('preview');
    (document.querySelector('[data-camera-shoot]') as HTMLButtonElement).click();
    await flushPromises();
    expect(x.c.state.value).toBe('taken');
    expect(x.stopped).toHaveBeenCalled();
    (document.querySelector('[data-camera-attach]') as HTMLButtonElement).click();
    await flushPromises();
    const taken = view.emitted('taken')?.[0] as [File, { duration?: number }] | undefined;
    expect(taken?.[0].type).toBe('image/jpeg');
    expect(taken?.[1]).toEqual({});
    expect(view.emitted('update:open')?.at(-1)).toEqual([false]);
    view.unmount();
    expect(x.c.state.value).toBe('idle');
  });
});
