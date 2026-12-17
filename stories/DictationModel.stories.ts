import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { provide } from 'vue';
import { LOCAL_DICTATION, type LocalDictation } from '../src/app/dictation-models.js';
import type { Session } from '../src/app/session.js';
import DictationModelPicker from '../src/components/DictationModelPicker.vue';
import { createSettings, memoryStorage } from '../src/settings/index.js';

// «Модель диктовки» in the settings: the agent's choice, the models of the server marked by how their words come, and
// the models of this computer the desktop carrier has.
const server = {
  models: [
    { id: 'parakeet:unified-asr-0.6b', title: 'unified-asr-0.6b (parakeet)', traits: ['file', 'stream'] },
    { id: 'whisper:small', title: 'small (whisper)', traits: ['file'] },
  ],
  default: 'parakeet:unified-asr-0.6b',
};
const session = { dictationModels: () => Promise.resolve(server) } as unknown as Session;
const local: LocalDictation = { models: () => [{ id: 'local:tinyasr-en-ru-uk', title: 'tinyasr en-ru-uk', traits: ['stream'], local: true }], open: () => Promise.resolve(null) };

const meta: Meta<typeof DictationModelPicker> = {
  title: 'Shell/Dictation model',
  component: DictationModelPicker,
  render: () => ({
    components: { DictationModelPicker },
    setup: () => ({ session, settings: createSettings(memoryStorage()) }),
    template: '<div class="w-80 p-3"><DictationModelPicker :session="session" :settings="settings" /></div>',
  }),
};
export default meta;

type Story = StoryObj<typeof DictationModelPicker>;

export const Server: Story = {};
export const WithThisComputer: Story = {
  globals: { lang: 'ru' },
  render: () => ({
    components: { DictationModelPicker },
    setup: () => {
      provide(LOCAL_DICTATION, local);
      return { session, settings: createSettings(memoryStorage({ 'mercurius.dictationModel': 'local:tinyasr-en-ru-uk' })) };
    },
    template: '<div class="w-80 p-3"><DictationModelPicker :session="session" :settings="settings" /></div>',
  }),
};
export const ChosenModelGone: Story = {
  globals: { lang: 'zh' },
  render: () => ({
    components: { DictationModelPicker },
    setup: () => ({ session, settings: createSettings(memoryStorage({ 'mercurius.dictationModel': 'nemotron:asr-streaming-0.6b' })) }),
    template: '<div class="w-80 p-3"><DictationModelPicker :session="session" :settings="settings" /></div>',
  }),
};
