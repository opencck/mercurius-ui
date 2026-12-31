import type { Meta, StoryObj } from '@storybook/vue3-vite';
import ChatFeed from '../src/chat/ChatFeed.vue';
import ChatSteps from '../src/chat/ChatSteps.vue';
import ConsoleMessage from '../src/console/ConsoleMessage.vue';
import ConsoleSteps from '../src/console/ConsoleSteps.vue';
import { createImages } from '../src/app/images.js';
import { createViewer } from '../src/app/viewer.js';
import ViewerPanel from '../src/viewer/ViewerPanel.vue';
import type { ChatMessage, FileRef, StepDetail, StepInfo } from '../src/protocol/index.js';
import type { Step } from '../src/state/index.js';
import { storySession } from './chat-session.js';

// The palette and the parts of the console side by side with the same messages in the chat (DESIGN.md Console).
const msg = (id: string, over: Partial<ChatMessage>): ChatMessage => ({
  id, author: 'bot', member: null, name: 'Mercurius', text: '', replyTo: null, buttons: [], files: [], at: null, editedAt: null, ...over,
});
const file = (name: string, over: Partial<FileRef> = {}): FileRef => ({ name, mime: null, size: 245_760, file: name, ...over });
const step = (id: string, title: string, state: Step['state'] = 'done', over: Partial<StepInfo> = {}): Step => {
  const [, tool, target] = /^(\w+)\((.*)\)$/.exec(title)!;
  const kind = tool === 'terminal' ? 'command' : tool === 'search_files' ? 'search' : tool === 'edit_file' ? 'edit' : 'read';
  return { id, title, state, info: { tool: tool!, kind, target: target!, note: '', reason: '', group: kind, fold: kind !== 'edit' && state === 'done', approved: false, detail: null, ...over } };
};
const details: Record<number, StepDetail> = {
  1: { files: [{ path: 'src/console/layout.ts', isNew: false, added: 2, removed: 1, more: 12, lines: [
    { kind: 'context', text: 'export type PaneRef = {', oldNo: 12, newNo: 12 }, { kind: 'remove', text: '  chat: string;', oldNo: 13 },
    { kind: 'add', text: '  chat: string | null;', newNo: 13 }, { kind: 'add', text: '  zoom?: number;', newNo: 14 }, { kind: 'context', text: '};', oldNo: 14, newNo: 15 }] }],
  command: null, exit: null, output: [], total: 0 },
  2: { files: [{ path: 'test/layout.test.ts', isNew: true, added: 24, removed: 0, more: 0, lines: Array.from({ length: 24 }, (_, i) => ({ kind: 'add' as const, text: i === 0 ? "import { expect, it } from 'vitest';" : `it('case ${String(i)}', () => expect(zoomStep(100, 1)).toBe(110));`, newNo: i + 1 })) }],
    command: null, exit: null, output: [], total: 0 },
  3: { files: [], command: 'npm test', exit: 1, output: ['Tests  1 failed | 40 passed (41)', 'AssertionError: expected 110 to be 125'], total: 480,
    tail: ['  at zoomStep (src/console/layout.ts:19:3)', '', 'Test Files  1 failed | 5 passed (6)', '     Tests  1 failed | 40 passed (41)'] },
};

const answer = `# The zoom of a pane
The size is kept with the pane in \`src/console/layout.ts\`, and **each console has its own**. Compare:

| | highlight.js | Shiki |
|---|---|---|
| Accuracy | approximate: \`import\` and \`const\` look alike | exact, the grammars of VS Code: types, properties, templates of Vue |
| Languages | about 190 | 200+, loaded one by one |

- the first thing
- the second, longer than a line of a narrow pane, so it has to wrap somewhere near here

\`\`\`ts
import type { ChatItem } from './protocol.js';

/** One step of the size. */
export function zoomStep(zoom: number, by: 1 | -1): number {
  const at = ZOOM_STEPS.indexOf(zoom); // where it is now
  return ZOOM_STEPS[at + by] ?? 100;
}
\`\`\`

\`\`\`diff
--- a/src/console/layout.ts
+++ b/src/console/layout.ts
@@ -12,5 +12,6 @@
 export type PaneRef = {
   id: string;
-  chat: string;
+  chat: string | null;
+  zoom?: number;
 };
\`\`\`

\`\`\`
docker compose up -d --build
\`\`\``;

const steps: Step[] = [
  step('1', 'read_file(src/console/layout.ts)'), step('2', 'search_files(zoom)'), step('3', 'edit_file(src/console/layout.ts)', 'done', { note: '+2 −1', detail: 1 }),
  step('4', 'terminal(npm test)', 'failed', { note: 'exit 1', detail: 3 }), step('5', 'edit_file(test/layout.test.ts)', 'done', { note: '+24 −0', detail: 2, approved: true }), step('6', 'terminal(npm test)'), step('7', 'terminal(npm run build)', 'running'),
];
const messages: ChatMessage[] = [
  msg('m1', { author: 'person', member: 1, name: 'Ann', text: 'Keep the size of each console, please.' }),
  msg('m2', { text: answer, steps: steps.slice(0, 6) }),
  msg('m3', { author: 'person', member: 2, name: 'Bob', text: 'And the files?', replyTo: 'm1', editedAt: '2026-12-16T10:00:00Z' }),
  msg('m4', { text: 'Here they are.', files: [
    file('layout.png'), file('voice.ogg', { kind: 'voice', duration: 42, transcript: 'Send me the layout when it is ready.' }), file('clip.mp4', { kind: 'video', duration: 102 }), file('report.pdf'),
  ] }),
  msg('m5', { text: 'Run `docker compose up -d` on the server?', buttons: [[{ text: 'Allow', data: 'a' }, { text: 'Always', data: 'b' }], [{ text: 'Deny', data: 'd' }]] }),
];
const setup = () => ({
  viewer: createViewer(),
  detailOf: (n: number) => Promise.resolve(details[n] ?? null),
  messages, steps, none: new Set<string>(), images: createImages(() => Promise.resolve('/x'), () => Promise.resolve(null)), session: { ...storySession({ items: messages }), stepDetail: (_: string, n: number) => Promise.resolve(details[n] ?? null) },
  byId: new Map(messages.map(m => [m.id, m])), stepsOf: new Map([['m2', steps.slice(0, 6)]]), open: () => undefined, resolve: () => null, nothing: () => undefined,
});

const meta: Meta = { title: 'Console/Look' };
export default meta;

/** The feed of a console in its palette. */
export const Feed: StoryObj = {
  render: () => ({
    components: { ConsoleMessage, ConsoleSteps },
    setup,
    template: `<div class="m-console min-h-screen space-y-5 p-4">
      <ConsoleMessage v-for="m in messages" :key="m.id" :message="m" chat="c" :mine="m.member === 1" group :steps="stepsOf.get(m.id) ?? []" :replied="byId.get(m.replyTo) ?? null"
        :detail-of="detailOf" :follows="false" cards can-press :picked="m.id === 'm5' ? 1 : null" :opened="none" :opened-steps="none" :images="images" :open-link="open" :resolve-image="resolve" :download="nothing" />
      <ConsoleSteps :steps="steps" :detail-of="detailOf" live :opened="none" />
      <p class="m-line m-status"><span class="m-star">✻</span><span>The agent is working… <span class="m-quiet">(Esc — stop)</span></span></p>
    </div>`,
  }),
};
export const FeedInLightTheme: StoryObj = { ...Feed, globals: { theme: 'light' } };

// spec: brief/client-app.md#мысли-агента, brief/client-app.md#ход-субагента (main repository)
const thought = (id: string, text: string): Step => ({ id, title: 'thought', state: 'done', info: { tool: 'thought', kind: 'thought', target: '', note: '', reason: '', group: '', fold: false, approved: false, detail: null, text } });
const way: Step[] = [
  thought('t1', 'First I look where the size is kept.'), ...steps.slice(0, 2), thought('t2', 'It is in `layout.ts`. I give the reading of the docs away and change the size meanwhile.'),
  step('d1', 'delegate_task(docs)', 'running', { kind: 'delegate', target: '', fold: false, parts: [{ run: 8, goal: 'Read the docs of dockview about sizes', state: 'running' }, { run: null, goal: 'Sum up what was found', state: 'waiting' }, { run: 9, goal: 'Find the old issues', state: 'done' }] }),
  ...steps.slice(2, 4),
];
/** A turn that goes on: thoughts between the actions, the parts of a delegation. */
export const Way: StoryObj = {
  render: () => ({
    components: { ChatSteps, ConsoleSteps },
    setup: () => ({ ...setup(), way }),
    template: `<div class="grid grid-cols-2 gap-6 p-4">
      <div class="m-console p-3"><ConsoleSteps :steps="way" :detail-of="detailOf" live :opened="none" :open-link="open" :resolve-image="resolve" /></div>
      <ChatSteps :steps="way" live :opened="none" :open-link="open" :resolve-image="resolve" />
    </div>`,
  }),
};
export const WayInLightTheme: StoryObj = { ...Way, globals: { theme: 'light' } };

/** The same messages in the chat: code and diffs lie on black, the rest is of the theme. */
export const SameInChat: StoryObj = {
  render: () => ({
    components: { ChatFeed },
    setup,
    template: `<div class="flex h-screen flex-col"><ChatFeed :session="session" :viewer="viewer" chat="ws:p1" group can-write buttons :images="images" :open-link="open" :download="nothing" /></div>`,
  }),
};
export const SameInChatLight: StoryObj = { ...SameInChat, globals: { theme: 'light' } };

/** The viewer panel at the side of a chat: the steps of a turn with what is behind them. */
export const ViewerAtTheSide: StoryObj = {
  render: () => ({
    components: { ChatFeed, ViewerPanel },
    setup: () => {
      const all = setup();
      all.viewer.open({ kind: 'steps', chat: 'ws:p1', message: 'm2', focus: null });
      return all;
    },
    template: `<div class="flex h-screen"><div class="flex min-w-0 flex-1 flex-col"><ChatFeed :session="session" :viewer="viewer" chat="ws:p1" group can-write buttons :images="images" :open-link="open" :download="nothing" /></div>
      <ViewerPanel :viewer="viewer" :session="session" :images="images" mode="side" :download="nothing" /></div>`,
  }),
};
export const ViewerAtTheSideLight: StoryObj = { ...ViewerAtTheSide, globals: { theme: 'light' } };
/** The palette of the dark theme of the app, chosen for the console. */
export const FeedInDarkPalette: StoryObj = { ...Feed, globals: { palette: 'dark' } };
