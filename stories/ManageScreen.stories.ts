import type { Meta, StoryObj } from '@storybook/vue3-vite';
import ManageScreen from '../src/manage/ManageScreen.vue';
import { storySession } from './chat-session.js';

// The management screen over a fixed agent: a project chosen, the sections of the agent of its owner. The session is
// made in the story itself: Storybook copies args, and a copy loses the reactive state.
const meta: Meta = {
  title: 'Manage/ManageScreen',
  render: () => ({
    components: { ManageScreen },
    setup: () => ({ session: storySession(), open: () => undefined }),
    template: '<div class="flex h-screen"><ManageScreen :session="session" :open-link="open" /></div>',
  }),
};
export default meta;

type Story = StoryObj;

export const Owner: Story = {};
export const RussianLight: Story = { globals: { lang: 'ru', theme: 'light' } };
