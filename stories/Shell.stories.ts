import type { Meta, StoryObj } from '@storybook/vue3-vite';
import AppShell from '../src/components/AppShell.vue';
import ChatScreen from '../src/chat/ChatScreen.vue';
import { createImages } from '../src/app/images.js';
import SignIn from '../src/components/SignIn.vue';
import TelegramSignIn from '../src/components/TelegramSignIn.vue';
import { createBotLogin } from '../src/app/login.js';
import { storySession } from './chat-session.js';

// The shell in both themes and the three languages (also on the toolbar), signed in and on the sign-in screen.
const meta: Meta<typeof AppShell> = {
  title: 'Shell/AppShell',
  component: AppShell,
  args: { server: 'https://agent.example', state: 'online' },
  render: (args) => ({
    components: { AppShell, ChatScreen },
    setup: () => ({ args, session: storySession(), images: createImages(() => Promise.resolve('/x'), () => Promise.resolve(null)), open: () => undefined }),
    template: '<AppShell v-bind="args"><ChatScreen :session="session" :images="images" :open-link="open" :download="null" /></AppShell>',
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

/** The ways through Telegram under the form: the bot link waits with its number and QR (the poll never answers). */
export const SignInThroughTelegram: StoryObj<typeof SignIn> = {
  render: () => ({
    components: { AppShell, SignIn, TelegramSignIn },
    setup: () => {
      const answers: Record<string, unknown> = {
        '/web/login/start': { request: 'r', link: 'https://t.me/mercurius_bot?start=login_Zm9vYmFyYmF6cXV4', digits: 47 },
        '/web/login/poll': { state: 'waiting' },
      };
      const fetchFn = (input: RequestInfo | URL): Promise<Response> => {
        const path = new URL(input instanceof Request ? input.url : input.toString()).pathname;
        return Promise.resolve(new Response(JSON.stringify(answers[path] ?? {}), { status: 200 }));
      };
      const bot = createBotLogin({ origin: 'https://agent.example', publicPem: 'PEM', device: 'Chrome (Windows)', fetch: fetchFn, onCode: () => undefined });
      void bot.begin();
      return { signIn: () => Promise.resolve('code'), bot, oidc: () => Promise.resolve(null), open: () => undefined };
    },
    template: '<AppShell :signed-in="false"><SignIn :sign-in="signIn" :with-address="false"><TelegramSignIn :bot="bot" :oidc="oidc" :open-link="open" /></SignIn></AppShell>',
  }),
};
