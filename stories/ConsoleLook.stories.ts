import type { Meta, StoryObj } from '@storybook/vue3-vite';
import ChatFeed from '../src/chat/ChatFeed.vue';
import ConsoleMessage from '../src/console/ConsoleMessage.vue';
import ConsoleSteps from '../src/console/ConsoleSteps.vue';
import { createImages } from '../src/app/images.js';
import type { ChatMessage, FileRef } from '../src/protocol/index.js';
import type { Step } from '../src/state/index.js';
import { storySession } from './chat-session.js';

// The palette and the parts of the console side by side with the same messages in the chat (DESIGN.md Console).
const msg = (id: string, over: Partial<ChatMessage>): ChatMessage => ({
  id, author: 'bot', member: null, name: 'Mercurius', text: '', replyTo: null, buttons: [], files: [], at: null, editedAt: null, ...over,
});
const file = (name: string, over: Partial<FileRef> = {}): FileRef => ({ name, mime: null, size: 245_760, file: name, ...over });
const step = (id: string, title: string, state: Step['state'] = 'done'): Step => ({ id, title, state });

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

const messages: ChatMessage[] = [
  msg('m1', { author: 'person', member: 1, name: 'Ann', text: 'Keep the size of each console, please.' }),
  msg('m2', { text: answer }),
  msg('m3', { author: 'person', member: 2, name: 'Bob', text: 'And the files?', replyTo: 'm1', editedAt: '2026-12-16T10:00:00Z' }),
  msg('m4', { text: 'Here they are.', files: [
    file('layout.png'), file('voice.ogg', { kind: 'voice', duration: 42, transcript: 'Send me the layout when it is ready.' }), file('clip.mp4', { kind: 'video', duration: 102 }), file('report.pdf'),
  ] }),
  msg('m5', { text: 'Run `docker compose up -d` on the server?', buttons: [[{ text: 'Allow', data: 'a' }, { text: 'Always', data: 'b' }], [{ text: 'Deny', data: 'd' }]] }),
];
const steps: Step[] = [
  step('1', 'read_file(src/console/layout.ts)'), step('2', 'search_files(zoom)'), step('3', 'edit_file(src/console/layout.ts)'),
  step('4', 'terminal(npm test)', 'failed'), step('5', 'edit_file(test/layout.test.ts)'), step('6', 'terminal(npm test)'), step('7', 'terminal(npm run build)', 'running'),
];

const setup = () => ({
  messages, steps, none: new Set<string>(), images: createImages(() => Promise.resolve('/x'), () => Promise.resolve(null)), session: storySession({ items: messages }),
  byId: new Map(messages.map(m => [m.id, m])), stepsOf: new Map([['m2', steps.slice(0, 6)]]), open: () => undefined, resolve: () => null, nothing: () => undefined,
});

const meta: Meta = { title: 'Console/Look' };
export default meta;

/** The feed of a console: the same in both themes of the app. */
export const Feed: StoryObj = {
  render: () => ({
    components: { ConsoleMessage, ConsoleSteps },
    setup,
    template: `<div class="m-console min-h-screen space-y-5 p-4">
      <ConsoleMessage v-for="m in messages" :key="m.id" :message="m" chat="c" :mine="m.member === 1" group :steps="stepsOf.get(m.id) ?? []" :replied="byId.get(m.replyTo) ?? null"
        :follows="false" cards can-press :picked="m.id === 'm5' ? 1 : null" :opened="none" :images="images" :open-link="open" :resolve-image="resolve" :download="nothing" />
      <ConsoleSteps :steps="steps" live :opened="none" />
      <p class="m-line m-status"><span class="m-star">✻</span><span>The agent is working… <span class="m-quiet">(Esc — stop)</span></span></p>
    </div>`,
  }),
};
export const FeedInLightTheme: StoryObj = { ...Feed, globals: { theme: 'light' } };

/** The same messages in the chat: code and diffs lie on black, the rest is of the theme. */
export const SameInChat: StoryObj = {
  render: () => ({
    components: { ChatFeed },
    setup,
    template: `<div class="flex h-screen flex-col"><ChatFeed :session="session" chat="ws:p1" group can-write buttons :images="images" :open-link="open" :download="nothing" /></div>`,
  }),
};
export const SameInChatLight: StoryObj = { ...SameInChat, globals: { theme: 'light' } };
