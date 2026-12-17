import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { computed, ref } from 'vue';
import type { Conversation } from '../src/app/conversation.js';
import ConversationBar from '../src/chat/ConversationBar.vue';

// The bar of a live conversation in place of the input: what is heard, the last answer of the agent — said aloud,
// or as a styled line of text when the agent has no model of speech synthesis.
const conversation = (o: { voice: boolean; speaking: boolean; heard: string; answer: string }): Conversation => ({
  available: computed(() => true),
  phase: ref('listening'),
  heard: ref(o.heard),
  answer: ref(o.answer),
  voice: ref(o.voice),
  canVoice: computed(() => o.voice),
  speaking: ref(o.speaking),
  seconds: ref(83),
  problem: ref(''),
  start: () => Promise.resolve(),
  stop: () => Promise.resolve(),
});

const meta: Meta<typeof ConversationBar> = { title: 'Chat/Live conversation', component: ConversationBar };
export default meta;
type Story = StoryObj<typeof ConversationBar>;

export const TextOnly: Story = {
  render: () => ({
    components: { ConversationBar },
    setup: () => ({ c: conversation({ voice: false, speaking: false, heard: 'and what about the day after', answer: 'Tomorrow is sunny, up to 18 °C; rain is likely in the evening.' }) }),
    template: '<div class="flex w-[36rem] p-3"><ConversationBar :conversation="c" /></div>',
  }),
};
export const Speaking: Story = {
  globals: { lang: 'ru' },
  render: () => ({
    components: { ConversationBar },
    setup: () => ({ c: conversation({ voice: true, speaking: true, heard: '', answer: 'Завтра солнечно, до 18 °C; вечером возможен дождь.' }) }),
    template: '<div class="flex w-[36rem] p-3"><ConversationBar :conversation="c" /></div>',
  }),
};
