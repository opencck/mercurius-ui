import type { Meta, StoryObj } from '@storybook/vue3-vite';
import VoiceMessage from '../src/chat/VoiceMessage.vue';
import { createImages } from '../src/app/images.js';

// A voice message of the feed: the play button that loads the sound when pressed, the length, the recognized words.
const images = createImages(() => Promise.resolve('/x'), () => Promise.resolve(null));
const meta: Meta<typeof VoiceMessage> = {
  title: 'Chat/VoiceMessage',
  component: VoiceMessage,
  args: {
    chat: 'ws:p5',
    images,
    file: { name: 'voice-2026-12-11.webm', mime: 'audio/webm', size: 48_000, file: 'f1', kind: 'voice', duration: 42, transcript: 'Remind me tomorrow at nine to call the bank and ask about the transfer.' },
  },
};
export default meta;

type Story = StoryObj<typeof VoiceMessage>;

export const Recognized: Story = {};
export const NotYetRecognized: Story = { args: { file: { name: 'voice.webm', mime: 'audio/webm', size: 9_000, file: 'f2', kind: 'voice', duration: 5, transcript: null } } };
export const AudioFile: Story = { args: { file: { name: 'answer.ogg', mime: 'audio/ogg', size: 30_000, file: 'f3', kind: 'audio' } } };
export const Russian: Story = { globals: { lang: 'ru' } };
