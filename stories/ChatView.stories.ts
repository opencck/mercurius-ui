import type { Meta, StoryObj } from '@storybook/vue3-vite';
import ChatView from '../src/components/ChatView.vue';
import { lines } from './fixtures.js';

const meta: Meta<typeof ChatView> = {
  title: 'Chat/ChatView',
  component: ChatView,
  args: { lines, typing: false, online: true, submit: () => Promise.resolve(true) },
  render: (args) => ({ components: { ChatView }, setup: () => ({ args }), template: '<div class="flex h-screen"><ChatView v-bind="args" /></div>' }),
};
export default meta;

type Story = StoryObj<typeof ChatView>;

export const Conversation: Story = {};
export const Empty: Story = { args: { lines: [] } };
export const Typing: Story = { args: { typing: true } };
export const Offline: Story = { args: { online: false } };
/** Markup from the agent stays text. */
export const MarkupIsText: Story = {
  args: { lines: [{ id: 'm9', from: 'agent', text: '<img src=x onerror=alert(1)> <b>bold?</b>', buttons: [], pending: false }] },
};
