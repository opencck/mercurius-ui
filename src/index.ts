// The shared part of the Mercurius clients: frames of the agent, the private chat, words, settings of the device, the
// safe render of answers and the components that show them. No transport here — the carriers bring their own.
export { parseServerFrame } from './frames.js';
export type { Button, Chat, ClientFrame, Project, ServerFrame } from './frames.js';
export { applyFrame, notSent, sent } from './chat.js';
export type { Line } from './chat.js';
export { addWords, currentLang, LANGS, t, useLang } from './i18n.js';
export type { Lang } from './i18n.js';
export type { ConnectionState, View } from './types.js';
export {
  applyTheme, createSettings, DEFAULT_SETTINGS, defaultStorage, loadSettings, memoryStorage, provideSettings, SETTINGS,
  SETTINGS_KEYS, THEMES, useSettings, VIEW_KINDS,
} from './settings/index.js';
export type { Settings, SettingsStorage, SettingsStore, Theme, ViewKind } from './settings/index.js';
export {
  codeLanguage, highlightCode, MAX_HIGHLIGHT, MAX_MARKDOWN, parseBlock, parseBlocks, parseMarkdown, provideRender,
  RENDER_CONTEXT, renderNodes, safeHref, safeImageUrl,
} from './render/index.js';
export type { HlNode, MdBlockPart, MdNode, MdTag, RenderContext } from './render/index.js';
export { default as AppShell } from './components/AppShell.vue';
export { default as ChatList } from './components/ChatList.vue';
export { default as ChatView } from './components/ChatView.vue';
export { default as MessageText } from './components/MessageText.js';
export { default as ProjectList } from './components/ProjectList.vue';
export { default as SettingsMenu } from './components/SettingsMenu.vue';
export { default as SettingsPanel } from './components/SettingsPanel.vue';
export { default as SignIn } from './components/SignIn.vue';
export { default as ViewSwitch } from './components/ViewSwitch.vue';
export { CAPABILITIES, externalUrl, NO_CAPABILITIES, useCapabilities, useLinkConfirm } from './carrier.js';
export type { Capabilities, Capability, LinkConfirmState, LinkRequest } from './carrier.js';
export { default as LinkConfirm } from './components/LinkConfirm.vue';
