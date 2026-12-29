// The shared part of the Mercurius clients: frames of the agent, the private chat, words, settings of the device, the
// safe render of answers and the components that show them. No transport here — the carriers bring their own.
export { addWords, currentLang, LANGS, t, useLang } from './i18n.js';
export type { Lang } from './i18n.js';
export type { ConnectionState } from './types.js';
export {
  applyPalette, applyTheme, createSettings, DEFAULT_SETTINGS, defaultStorage, loadSettings, memoryStorage, PALETTES, paletteOf, provideSettings, SETTINGS,
  SETTINGS_KEYS, THEMES, useSettings, VIEW_KINDS,
} from './settings/index.js';
export type { Palette, PaletteChoice, Settings, SettingsStorage, SettingsStore, ShellMode, Theme, ViewKind } from './settings/index.js';
export { default as ManageScreen } from './manage/ManageScreen.vue';
export {
  languageOf, MAX_HIGHLIGHT, MAX_MARKDOWN, parseDiff, parseBlock, parseBlocks, parseMarkdown, provideRender,
  RENDER_CONTEXT, renderNodes, safeHref, safeImageUrl, tokensOf,
} from './render/index.js';
export type { DiffFile, DiffLine, MdBlockPart, MdNode, MdTag, RenderContext, Token } from './render/index.js';
export { default as AppShell } from './components/AppShell.vue';
export { default as NoticeBar } from './kit/NoticeBar.vue';
export { default as PickButton } from './kit/PickButton.vue';
export { default as InlineEdit } from './kit/InlineEdit.vue';
export { default as MultiPick } from './kit/MultiPick.vue';
export { default as SearchField } from './kit/SearchField.vue';
export { default as RowMenu } from './kit/RowMenu.vue';
export { default as FieldRow } from './kit/FieldRow.vue';
export { default as MessageText } from './components/MessageText.js';
export { default as SettingsMenu } from './components/SettingsMenu.vue';
export { default as SettingsPanel } from './components/SettingsPanel.vue';
export { default as NoticeSettings } from './components/NoticeSettings.vue';
export { default as SignIn } from './components/SignIn.vue';
export { default as TelegramSignIn } from './components/TelegramSignIn.vue';
export { default as QrCode } from './components/QrCode.vue';
export { default as AgentMenu } from './components/AgentMenu.vue';
export type { AgentEntry } from './components/AgentMenu.vue';
export { default as ViewSwitch } from './components/ViewSwitch.vue';
export { CAPABILITIES, externalUrl, NO_CAPABILITIES, useCapabilities, useLinkConfirm } from './carrier.js';
export type { Capabilities, Capability, LinkConfirmState, LinkRequest } from './carrier.js';
export { default as LinkConfirm } from './components/LinkConfirm.vue';
export * from './app/index.js';
export { fill } from './chat/words.js';
export { default as ChatScreen } from './chat/ChatScreen.vue';
export { default as ChatPane } from './chat/ChatPane.vue';
export { default as ChatSidebar } from './chat/ChatSidebar.vue';
export { default as ConfirmDialog } from './chat/ConfirmDialog.vue';
export { default as ViewerPanel } from './viewer/ViewerPanel.vue';
export { default as ConsoleScreen } from './console/ConsoleScreen.vue';
export { default as ConsolePane } from './console/ConsolePane.vue';
export * from './console/layout.js';
export { default as CodeView } from './files/CodeView.vue';
export { default as FileIcon } from './files/FileIcon.vue';
export { default as FileTree } from './files/FileTree.vue';
export { iconOf } from './files/icons.js';
export { rowsOfTree } from './files/tree.js';
export type { Entry as FileEntry, Folder as FileFolder, TreeRow } from './files/tree.js';
