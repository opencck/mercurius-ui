import type { Meta, StoryObj } from '@storybook/vue3-vite';
import JobsList from '../src/jobs/JobsList.vue';
import { storySession } from './chat-session.js';

// The jobs of a context, live: a job that waits for an answer to its question and one that runs by the clock; the
// switch of the context as in the panel of the console.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
const meta: Meta = {
  title: 'Jobs/JobsList',
  render: () => ({
    components: { JobsList },
    setup: () => ({ session: storySession() }),
    template: '<div class="max-w-xl p-4"><JobsList :session="session" context="project:3" switchable /></div>',
  }),
};
export default meta;

type Story = StoryObj;

export const Panel: Story = {};
export const RussianLight: Story = { globals: { lang: 'ru', theme: 'light' } };
