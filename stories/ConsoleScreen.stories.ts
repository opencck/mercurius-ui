import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { createDrafts } from '../src/app/drafts.js';
import { createInputHistory } from '../src/app/history.js';
import { createImages } from '../src/app/images.js';
import ConsoleScreen from '../src/console/ConsoleScreen.vue';
import { memoryStorage } from '../src/settings/index.js';
import { storySession } from './chat-session.js';

// The console view over a fixed agent: the private chat as a console, the tiling, the status line. The session is
// made in the story itself: Storybook copies args, and a copy loses the reactive state.
type Variant = { working?: boolean; long?: boolean };

const meta: Meta<Variant> = {
  title: 'Console/ConsoleScreen',
  render: (args) => ({
    components: { ConsoleScreen },
    setup: () => {
      const storage = memoryStorage();
      return {
        session: storySession(args),
        images: createImages(() => Promise.resolve('/x'), () => Promise.resolve(null)),
        drafts: createDrafts(storage),
        history: createInputHistory(storage),
        open: () => undefined,
      };
    },
    template: '<div class="flex h-screen"><ConsoleScreen :session="session" :images="images" :drafts="drafts" :history="history" :open-link="open" /></div>',
  }),
};
export default meta;

type Story = StoryObj<Variant>;

export const Console: Story = {};
export const Working: Story = { args: { working: true } };
export const LongChat: Story = { args: { long: true } };
export const RussianLight: Story = { globals: { lang: 'ru', theme: 'light' } };
