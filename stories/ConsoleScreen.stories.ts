import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { createDrafts } from '../src/app/drafts.js';
import { createInputHistory } from '../src/app/history.js';
import { createImages } from '../src/app/images.js';
import { preset } from '../src/console/layout.js';
import { createAppWindow, webWindowHost } from '../src/app/windows.js';
import { windowsLoaded } from '../src/state/index.js';
import AppShell from '../src/components/AppShell.vue';
import ConsoleScreen from '../src/console/ConsoleScreen.vue';
import { memoryStorage } from '../src/settings/index.js';
import { storyBytes, storySession } from './chat-session.js';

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
        images: createImages(() => Promise.resolve('/x'), storyBytes),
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
        images: createImages(() => Promise.resolve('/x'), storyBytes), drafts: createDrafts(storage), history: createInputHistory(storage), open: () => undefined,
      };
    },
    template: '<AppShell server="https://a.example" state="online" mode="console" :session="session"><ConsoleScreen :session="session" :images="images" :drafts="drafts" :history="history" :open-link="open" /></AppShell>',
  }),
};

/** Files kept in memory beside the chats: a file is opened, typed in, saved, moved in the tree and dragged onto a pane.
 *  `big.log` is 9 MB. A window asked for is told in the title of the page. */
export const WithFiles: Story = {
  render: () => ({
    components: { ConsoleScreen },
    setup: () => {
      const storage = memoryStorage();
      const source = 'sandbox:project:1';
      const disk = new Map<string, string>([
        ['README.md', '# Notes\n\n- one\n- two\n'], ['docs/a.md', 'first\nsecond\nthird\n'], ['src/main.ts', Array.from({ length: 400 }, (_, i) => `export const line${String(i)} = ${String(i)};`).join('\n') + '\n'],
        ['src/lib/deep.ts', 'export {};\n'], ['big.log', Array.from({ length: 150_000 }, (_, i) => `2026-12-30 12:00:00 line ${String(i)} of a long log, something happened`).join('\n').slice(0, 9 * 1024 * 1024)],
      ]);
      const sum = async (text: string): Promise<string> => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
      const list = (folder: string) => {
        const at = folder === '' ? '' : folder + '/';
        const items = new Map<string, 'file' | 'folder'>();
        for (const path of disk.keys()) {
          if (path.startsWith(at)) {
            const [name, ...more] = path.slice(at.length).split('/');
            items.set(name!, more.length > 0 ? 'folder' : 'file');
          }
        }
        return [...items].map(([name, kind]) => ({ name, kind, size: disk.get(at + name)?.length ?? 0, modified: 1, repo: false, secret: false }));
      };
      const base = storySession();
      const session: typeof base = {
        ...base,
        layout: () => Promise.resolve({ layout: preset('columns', ['files:project:1', 'ws:p1', 'jobs:project:1']), version: 1, dropped: [] }),
        explorerSources: () => Promise.resolve([{ id: source, kind: 'sandbox' as const, online: true, edit: true }]),
        explorerList: (_s, paths) => Promise.resolve(paths.map(path => ({ path, state: 'ready' as const, repo: false, more: 0, items: list(path) }))),
        explorerRead: (_s, path) => Promise.resolve(disk.has(path) ? { path, size: disk.get(path)!.length, modified: 1, kind: 'text' as const, secret: false, consent: false, url: '/disk/' + path } : { error: 'gone' }),
        explorerWrite: async (_s, path, text) => {
          disk.set(path, text);
          return { state: 'done' as const, sha256: await sum(text) };
        },
        explorerMove: (_s, from, to) => {
          for (const [path, text] of [...disk]) {
            if (path === from || path.startsWith(from + '/')) {
              disk.delete(path);
              disk.set(to + path.slice(from.length), text);
            }
          }
          return Promise.resolve({ state: 'done' as const, sha256: '' });
        },
        gitRepos: () => Promise.resolve({ items: [], off: false, make: false }),
        putWindow: w => Promise.resolve(w),
      };
      session.state.value = windowsLoaded(session.state.value, 'main', []);
      const agent = session.state.value.agents.main!;
      session.state.value = { ...session.state.value, agents: { main: { ...agent, features: [...agent.features, 'windows', 'explorer.edit', 'explorer.parts'] } } };
      let last = { x: 1, y: 1 };
      window.addEventListener('dragend', e => (last = { x: e.clientX, y: e.clientY }), { capture: true });
      const win = createAppWindow({ session, view: 'console', storage, host: { ...webWindowHost(''), dragOut: true, open: id => (document.title = 'window ' + id), pointer: () => Promise.resolve({ at: last, over: last.x > 0 && last.y > 0 && last.x < innerWidth && last.y < innerHeight }) } });
      return {
        session, win, drafts: createDrafts(storage), history: createInputHistory(storage), open: () => undefined, place: win.place,
        images: createImages(() => Promise.resolve('/x'), path => Promise.resolve(new Blob([disk.get(path.slice(6)) ?? ''], { type: 'text/plain' }))),
      };
    },
    template: '<div class="flex h-screen"><ConsoleScreen :session="session" :images="images" :drafts="drafts" :history="history" :open-link="open" :win="win" :place="place" /></div>',
  }),
};
