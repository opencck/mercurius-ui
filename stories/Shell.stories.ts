import type { Meta, StoryObj } from '@storybook/vue3-vite';
import AppShell from '../src/components/AppShell.vue';
import ChatView from '../src/components/ChatView.vue';
import SignIn from '../src/components/SignIn.vue';
import { lines } from './fixtures.js';

// The shell in both themes and the three languages (also on the toolbar), signed in and on the sign-in screen.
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
export const Light: Story = { globals: { theme: 'light' } };
export const Russian: Story = { globals: { lang: 'ru' } };
export const Chinese: Story = { globals: { lang: 'zh', theme: 'light' } };
export const ConsoleMode: Story = { args: { mode: 'console' } };
export const Reconnecting: Story = { args: { state: 'offline' } };
export const Refused: Story = { args: { state: 'refused' } };

/** Signed out: only the header with the settings, so language and theme are chosen before sign-in. */
export const SignedOut: Story = {
  render: () => ({
    components: { AppShell, SignIn },
    setup: () => ({ signIn: () => Promise.resolve('code') }),
    template: '<AppShell :signed-in="false"><SignIn :sign-in="signIn" /></AppShell>',
  }),
};
export const SignedOutRussianLight: Story = { ...SignedOut, globals: { lang: 'ru', theme: 'light' } };

export const SignInForm: StoryObj<typeof SignIn> = {
  render: () => ({
    components: { SignIn },
    setup: () => ({ signIn: () => Promise.resolve('code') }),
    template: '<SignIn :sign-in="signIn" notice="" />',
  }),
};
