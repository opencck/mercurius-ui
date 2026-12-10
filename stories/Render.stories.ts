import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { onBeforeUnmount, ref } from 'vue';
import MessageText from '../src/components/MessageText.js';

// The render of an answer: ordinary Markdown, a hostile answer (raw HTML, javascript: links, images from other
// hosts) and a streaming one. Links ask before going (an alert stands for the carrier's dialog); only the image
// the "carrier" resolves as its own file is shown.
const own = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGPQv/CeJMQwqmFUw/DVAADfTe4QPPYlqgAAAABJRU5ErkJggg==';
const resolveImage = (src: string): string | null => (src === 'attachment:1' ? own : null);
const openLink = (url: string): void => {
  // the carrier's confirmation dialog in a real app
  window.alert('Open ' + url + '?');
};

const ordinary = `## Deploy plan

The site goes up in **three** steps, see https://example.org/docs and [the guide](https://example.org/guide):

1. pull the code
2. build the image
3. run \`docker compose up -d\`

> Check the logs after each step.

| step | time |
|:-----|-----:|
| pull | 5 s |
| build | 2 min |

\`\`\`ts
// the health check
export async function ready(url: string): Promise<boolean> {
  const res = await fetch(url + '/health');
  return res.ok && (await res.json()).status === 'ok';
}
\`\`\`

\`\`\`bash
docker compose logs --tail=50 app | grep -i error
\`\`\`

![chart of the build](attachment:1)`;

const hostile = `<script>alert(1)</script> <img src=x onerror=alert(2)> <iframe src="https://evil.example"></iframe>

[click me](javascript:alert(3)) · [data](data:text/html,<script>alert(4)</script>) · [creds](https://user:pass@evil.example/)

![tracking pixel](https://evil.example/p.png) ![local](file:///etc/passwd)

<div style="position:fixed;inset:0">overlay</div>

\`\`\`html
<b>markup inside code stays code</b><script>alert(5)</script>
\`\`\``;

const meta: Meta<typeof MessageText> = {
  title: 'Render/MessageText',
  component: MessageText,
  args: { text: ordinary, openLink, resolveImage },
  render: (args) => ({ components: { MessageText }, setup: () => ({ args }), template: '<div class="max-w-2xl p-6"><MessageText v-bind="args" /></div>' }),
};
export default meta;

type Story = StoryObj<typeof MessageText>;

export const Ordinary: Story = {};
export const OrdinaryLight: Story = { globals: { theme: 'light' } };
/** Nothing here becomes an element, a link to a bad address, or an image from another host. */
export const Hostile: Story = { args: { text: hostile } };
/** Without the carrier's handlers links show their address as text and images stay text. */
export const NoHandlers: Story = {
  render: () => ({ components: { MessageText }, setup: () => ({ text: ordinary }), template: '<div class="max-w-2xl p-6"><MessageText :text="text" /></div>' }),
};

/** An answer arriving in pieces: finished blocks are parsed once, only the tail again. */
export const Streaming: Story = {
  render: () => ({
    components: { MessageText },
    setup() {
      const text = ref('');
      let i = 0;
      const timer = window.setInterval(() => {
        i = i >= ordinary.length ? 0 : i + 7;
        text.value = ordinary.slice(0, i);
      }, 40);
      onBeforeUnmount(() => window.clearInterval(timer));
      return { text, openLink, resolveImage };
    },
    template: '<div class="max-w-2xl p-6"><MessageText :text="text" streaming :open-link="openLink" :resolve-image="resolveImage" /></div>',
  }),
};

/** The console view's look: prompt, tool lines, results and the answer in monospace (DESIGN.md Console). */
export const ConsoleLook: Story = {
  render: () => ({
    components: { MessageText },
    setup: () => ({ text: ordinary.split('\n\n').slice(0, 3).join('\n\n'), openLink, resolveImage }),
    template: `<div class="m-console min-h-screen p-6">
      <p><span class="m-console-prompt">❯</span> deploy the site</p>
      <p><span class="m-console-tool">● terminal</span><span class="m-console-dim">("git pull")</span> <span class="m-console-ok">✓</span> <span class="m-console-dim">(1.2s)</span></p>
      <p><span class="m-console-tool">● terminal</span><span class="m-console-dim">("docker compose build")</span> <span class="m-console-error">✗ exit 1</span></p>
      <div class="mt-2"><MessageText :text="text" :open-link="openLink" :resolve-image="resolveImage" /></div>
      <p class="m-console-dim mt-4">site · model · 42% context · online</p>
    </div>`,
  }),
};
