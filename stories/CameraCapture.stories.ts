import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { createCamera, type CameraEnv } from '../src/app/camera.js';
import CameraCapture from '../src/chat/CameraCapture.vue';

// The window of a shot from the camera of the input. Here the camera is a stand-in: refused, or a photo already taken
// (a drawn frame); in the app it is the camera of the device, asked for after the button of the input.
const env = (refuse: boolean): CameraEnv => ({
  media: {
    getUserMedia: () => (refuse ? Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })) : Promise.resolve({ getTracks: () => [] } as unknown as MediaStream)),
    enumerateDevices: () => Promise.resolve([{ kind: 'videoinput', deviceId: 'front', label: 'Front camera' }, { kind: 'videoinput', deviceId: 'back', label: 'Back camera' }]),
  },
  Recorder: class {
    static isTypeSupported = (): boolean => false;
    state = 'inactive';
    mimeType = '';
    start(): void {}
    stop(): void {}
    addEventListener(): void {}
  },
  frame: () => {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 480;
    const g = c.getContext('2d')!;
    g.fillStyle = '#1e3a5f';
    g.fillRect(0, 0, 640, 480);
    g.fillStyle = '#e8eef5';
    g.font = '48px sans-serif';
    g.fillText('photo', 250, 250);
    return new Promise(resolve => c.toBlob(b => resolve(b), 'image/jpeg', 0.9));
  },
  now: () => Date.now(),
  clock: { later: (ms, fn) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); } },
});

const meta: Meta<typeof CameraCapture> = {
  title: 'Chat/Camera',
  component: CameraCapture,
};
export default meta;

type Story = StoryObj<typeof CameraCapture>;

export const Refused: Story = {
  render: () => ({ components: { CameraCapture }, setup: () => ({ camera: createCamera(env(true)) }), template: '<CameraCapture :open="true" :camera="camera" />' }),
};
export const PhotoTaken: Story = {
  globals: { lang: 'ru' },
  render: () => ({
    components: { CameraCapture },
    setup: () => {
      const camera = createCamera(env(false));
      void camera.open().then(() => camera.photo(document.createElement('video')));
      return { camera };
    },
    template: '<CameraCapture :open="true" :camera="camera" />',
  }),
};
