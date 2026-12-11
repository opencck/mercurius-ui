import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { useLinkConfirm } from '../src/carrier.js';
import LinkConfirm from '../src/components/LinkConfirm.vue';

// The question before an address of an answer opens outside the app: the link text may say one site and lead to
// another, so the host comes first.
const meta: Meta<typeof LinkConfirm> = {
  title: 'Shell/LinkConfirm',
  component: LinkConfirm,
  render: () => ({
    components: { LinkConfirm },
    setup() {
      const opened: string[] = [];
      const links = useLinkConfirm((url) => opened.push(url));
      links.ask('https://docs.example.org/guide/install?from=answer#linux');
      return { links };
    },
    template: '<div class="p-4"><button class="underline" @click="links.ask(\'https://example.org\')">ask again</button><LinkConfirm :links="links" /></div>',
  }),
};
export default meta;

type Story = StoryObj<typeof LinkConfirm>;

export const Question: Story = {};
export const QuestionRussian: Story = { globals: { lang: 'ru' } };
export const QuestionChineseLight: Story = { globals: { lang: 'zh', theme: 'light' } };
