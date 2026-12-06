import type { Meta, StoryObj } from '@storybook/vue3-vite';
import AppShell from '../src/components/AppShell.vue';
import ChatView from '../src/components/ChatView.vue';
import SignIn from '../src/components/SignIn.vue';
import { lines } from './fixtures.js';

const meta: Meta<typeof AppShell> = {
  title: 'Shell/AppShell',
  component: AppShell,
  args: { server: 'https://agent.example', state: 'online', view: 'private' },
  render: (args) => ({
    components: { AppShell, ChatView },
    setup: () => ({ args, lines, submit: () => Promise.resolve(true) }),
    template: '<AppShell v-bind="args"><ChatView :lines="lines" :typing="false" :online="args.state === \'online\'" :submit="submit" /></AppShell>',
  }),
};
export default meta;

type Story = StoryObj<typeof AppShell>;

export const Online: Story = {};
export const Reconnecting: Story = { args: { state: 'offline' } };
export const Refused: Story = { args: { state: 'refused' } };

export const SignInForm: StoryObj<typeof SignIn> = {
  render: () => ({
    components: { SignIn },
    setup: () => ({ signIn: () => Promise.resolve('code') }),
    template: '<SignIn :sign-in="signIn" notice="" />',
  }),
};
