// The shared part of the Mercurius clients: frames of the agent, the private chat, words, and the components that show
// them. No transport here — the desktop client and the web app bring their own connections.
export { parseServerFrame } from './frames.js';
export type { Button, Chat, ClientFrame, Project, ServerFrame } from './frames.js';
export { applyFrame, notSent, sent } from './chat.js';
export type { Line } from './chat.js';
export { addWords, systemLang, t, useLang } from './i18n.js';
export type { Lang } from './i18n.js';
export type { ConnectionState, View } from './types.js';
export { default as AppShell } from './components/AppShell.vue';
export { default as ChatList } from './components/ChatList.vue';
export { default as ChatView } from './components/ChatView.vue';
export { default as ProjectList } from './components/ProjectList.vue';
export { default as SignIn } from './components/SignIn.vue';
