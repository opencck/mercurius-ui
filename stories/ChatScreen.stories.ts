import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { createDrafts } from '../src/app/drafts.js';
import { createImages } from '../src/app/images.js';
import ChatScreen from '../src/chat/ChatScreen.vue';
import { memoryStorage } from '../src/settings/index.js';
import { storySession } from './chat-session.js';

// The whole chat view over a fixed agent: sidebar, a chat with replies, a card and an answer being written. The
// session is made in the story itself: Storybook copies args, and a copy loses the reactive state.
type Variant = { working?: boolean; offline?: boolean; empty?: boolean; long?: boolean };

const meta: Meta<Variant> = {
  title: 'Chat/ChatScreen',
  render: (args) => ({
    components: { ChatScreen },
    setup: () => ({
      session: storySession(args),
      images: createImages(() => Promise.resolve('/x'), () => Promise.resolve(null)),
      drafts: createDrafts(memoryStorage()),
      open: () => undefined,
    }),
    template: '<div class="flex h-screen"><ChatScreen :session="session" :images="images" :drafts="drafts" :open-link="open" :download="null" /></div>',
  }),
};
export default meta;

type Story = StoryObj<Variant>;

export const Chat: Story = {};
export const Working: Story = { args: { working: true } };
export const Offline: Story = { args: { offline: true } };
export const NoChats: Story = { args: { empty: true } };
/** 3000 messages: only those near the view are in the page. */
export const LongChat: Story = { args: { long: true } };
export const RussianLight: Story = { globals: { lang: 'ru', theme: 'light' } };
export const Chinese: Story = { globals: { lang: 'zh' } };
