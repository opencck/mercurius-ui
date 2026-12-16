import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { createDrafts } from '../src/app/drafts.js';
import { createInputHistory } from '../src/app/history.js';
import { createImages } from '../src/app/images.js';
import { preset } from '../src/console/layout.js';
import AppShell from '../src/components/AppShell.vue';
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

/** Steps with more behind them than the feed shows: "… +N lines" opens the viewer panel over the consoles. */
export const WithSteps: Story = {
  render: () => ({
    components: { AppShell, ConsoleScreen },
    setup: () => {
      const storage = memoryStorage();
      const lines = Array.from({ length: 40 }, (_, i) => ({ kind: i % 3 === 0 ? 'remove' as const : 'add' as const, text: `const line${String(i)} = ${String(i)};`, oldNo: i + 1, newNo: i + 1 }));
      const step = (id: string, tool: string, detail: number) => ({ id, title: tool, state: 'done' as const, info: { tool, kind: 'edit', target: 'src/a.ts', note: '+27 −13', reason: '', group: 'g', fold: false, approved: false, detail } });
      const session = storySession({ items: [{ id: 'm1', author: 'bot', member: null, name: 'Mercurius', text: 'Done.', replyTo: null, buttons: [], files: [], at: null, editedAt: null, steps: [...Array.from({ length: 30 }, (_, i) => step('r' + String(i), 'read_file', 3)), step('s1', 'write_file', 1), step('s2', 'run_command', 2)] }] });
      return {
        session: {
          ...session,
          layout: () => Promise.resolve({ layout: preset('grid', ['ws:p1', 'ws:c1', 'ws:c2', 'telegram:-100']), version: 1, dropped: [] }),
          stepDetail: (_: string, n: number) => Promise.resolve(n === 1
            ? { files: [{ path: 'src/a.ts', isNew: false, added: 27, removed: 13, more: 0, lines }], command: null, exit: null, output: [], total: 0 }
            : n === 3 ? null : { files: [], command: 'make', exit: 0, output: Array.from({ length: 10 }, (_, i) => `out ${String(i)}`), total: 90, tail: ['the end'] }),
        },
        images: createImages(() => Promise.resolve('/x'), () => Promise.resolve(null)), drafts: createDrafts(storage), history: createInputHistory(storage), open: () => undefined,
      };
    },
    template: '<AppShell server="https://a.example" state="online" mode="console" :session="session"><ConsoleScreen :session="session" :images="images" :drafts="drafts" :history="history" :open-link="open" /></AppShell>',
  }),
};
