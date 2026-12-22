// Language, theme and view of the client app, remembered on the device: so they apply before sign-in (the sign-in
// screen is already in the chosen language and theme) and survive signing out. The storage is the carrier's choice;
// by default localStorage, and memory where there is none (a sandboxed frame, a test).
// spec: brief/client-app.md#язык-тема-и-вид
import { inject, provide, reactive, readonly } from 'vue';
import type { DeepReadonly, InjectionKey } from 'vue';
import { LANGS, useLang } from '../i18n.js';
import type { Lang } from '../i18n.js';

/** dark — the night blue of the brand, black — the same on pure black, light — paper */
export type Theme = 'dark' | 'black' | 'light';
/** The colours of the console, of code and of changes: black as Claude Code, the dark ones of the app, light. */
export type Palette = 'black' | 'dark' | 'light';
/** `theme` — the palette of the same name as the theme of the app */
export type PaletteChoice = 'theme' | Palette;
/** The two views of the same chats: chat view and console view. */
export type ViewKind = 'chat' | 'console';
/** what the header switches between: the two views of the chats and the management (never the view at start) */
export type ShellMode = ViewKind | 'manage';

export interface Settings {
  lang: Lang;
  theme: Theme;
  palette: PaletteChoice;
  /** the view last chosen: the app opens in it */
  view: ViewKind;
  /** holding the space bar dictates into the input (spec: brief/client-app.md#диктовка-удержанием-пробела) */
  voiceInput: 'on' | 'off';
  /** the model of the dictation of this device, '' — the agent's choice (spec: brief/client-app.md#выбор-модели-диктовки) */
  dictationModel: string;
  /** the model the answers of a live conversation are said with on this device, '' — the agent's choice */
  voiceModel: string;
  /** whether a live conversation started here tells the voices apart, where the agent can */
  speakers: 'on' | 'off';
  /** what the action button of the input does in the chat view (spec: brief/client-app.md#кнопка-действия-у-поля-ввода) */
  chatAction: ChatAction;
  /** the same for the input of a console */
  consoleAction: ConsoleAction;
  /** who suggests the next message: 'on' — the model of the chat, 'off' — nobody, else a model (spec: brief/client-app.md#подсказка-следующего-сообщения) */
  nextMessage: string;
  /** what the system tells while the window is away (spec: brief/client-app.md#уведомления-и-отметки): an answer */
  noticeAnswer: 'on' | 'off';
  /** a confirmation card or a question */
  noticeCard: 'on' | 'off';
  /** the end of a long turn */
  noticeTurn: 'on' | 'off';
  /** messages of other people */
  noticePeople: 'on' | 'off';
}

/** What the action button of an input can do: a live conversation, a voice message, a file, a shot of the camera. */
export type ChatAction = 'voice' | 'talk';
export type ConsoleAction = 'talk' | 'voice' | 'file' | 'camera';
export const CHAT_ACTIONS: readonly ChatAction[] = ['voice', 'talk'];
export const CONSOLE_ACTIONS: readonly ConsoleAction[] = ['talk', 'voice', 'file', 'camera'];

/** Where settings live; a device store of the carrier fits as is. */
export interface SettingsStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export const THEMES: readonly Theme[] = ['black', 'dark', 'light'];
export const PALETTES: readonly PaletteChoice[] = ['theme', 'black', 'dark', 'light'];
export const VIEW_KINDS: readonly ViewKind[] = ['chat', 'console'];
export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({ lang: 'en', theme: 'dark', palette: 'theme', view: 'chat', voiceInput: 'off', dictationModel: '', voiceModel: '', speakers: 'on', chatAction: 'voice', consoleAction: 'talk', nextMessage: 'on', noticeAnswer: 'on', noticeCard: 'on', noticeTurn: 'on', noticePeople: 'off' });
export const SETTINGS_KEYS: Readonly<Record<keyof Settings, string>> = Object.freeze({
  lang: 'mercurius.lang',
  theme: 'mercurius.theme',
  palette: 'mercurius.palette',
  view: 'mercurius.view',
  voiceInput: 'mercurius.voiceInput',
  dictationModel: 'mercurius.dictationModel',
  voiceModel: 'mercurius.voiceModel',
  speakers: 'mercurius.speakers',
  chatAction: 'mercurius.chatAction',
  consoleAction: 'mercurius.consoleAction',
  nextMessage: 'mercurius.nextMessage',
  noticeAnswer: 'mercurius.noticeAnswer',
  noticeCard: 'mercurius.noticeCard',
  noticeTurn: 'mercurius.noticeTurn',
  noticePeople: 'mercurius.noticePeople',
});

import { MODEL_REF } from '../app/dictation-models.js';

/** the settings that keep a model reference, '' — the agent's choice; nextMessage has words of its own of the same shape */
const MODELS = ['dictationModel', 'voiceModel', 'nextMessage'] as const;
type ModelKey = (typeof MODELS)[number];
const ALLOWED: { [K in Exclude<keyof Settings, ModelKey>]: readonly Settings[K][] } = {
  lang: LANGS, theme: THEMES, palette: PALETTES, view: VIEW_KINDS, voiceInput: ['on', 'off'], speakers: ['on', 'off'], chatAction: CHAT_ACTIONS, consoleAction: CONSOLE_ACTIONS,
  noticeAnswer: ['on', 'off'], noticeCard: ['on', 'off'], noticeTurn: ['on', 'off'], noticePeople: ['on', 'off'],
};

/** Whether a value fits a setting: one of its options, or a model reference for a setting that keeps a model. */
function allowed(key: keyof Settings, value: string): boolean {
  return (MODELS as readonly string[]).includes(key) ? value === '' || MODEL_REF.test(value) : (ALLOWED[key as Exclude<keyof Settings, ModelKey>] as readonly string[]).includes(value);
}

/** Settings in memory only; `initial` — values by storage key. */
export function memoryStorage(initial: Record<string, string> = {}): SettingsStorage {
  const map = new Map(Object.entries(initial));
  return { get: key => map.get(key) ?? null, set: (key, value) => void map.set(key, value) };
}

/** localStorage when it is there and works; memory otherwise (access to it may throw, e.g. in a sandboxed frame). */
export function defaultStorage(): SettingsStorage {
  try {
    const ls = globalThis.localStorage;
    const probe = 'mercurius.probe';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return {
      get: key => {
        try {
          return ls.getItem(key);
        } catch {
          return null;
        }
      },
      set: (key, value) => {
        try {
          ls.setItem(key, value);
        } catch {
          // full or forbidden: the choice lasts until the page closes
        }
      },
    };
  } catch {
    return memoryStorage();
  }
}

function pick<K extends keyof Settings>(key: K, raw: string | null): Settings[K] {
  return (raw !== null && allowed(key, raw) ? raw : DEFAULT_SETTINGS[key]) as Settings[K];
}

/** The stored settings; an unknown or missing value gives the default. */
export function loadSettings(storage: SettingsStorage): Settings {
  return {
    lang: pick('lang', storage.get(SETTINGS_KEYS.lang)),
    theme: pick('theme', storage.get(SETTINGS_KEYS.theme)),
    palette: pick('palette', storage.get(SETTINGS_KEYS.palette)),
    view: pick('view', storage.get(SETTINGS_KEYS.view)),
    voiceInput: pick('voiceInput', storage.get(SETTINGS_KEYS.voiceInput)),
    dictationModel: pick('dictationModel', storage.get(SETTINGS_KEYS.dictationModel)),
    voiceModel: pick('voiceModel', storage.get(SETTINGS_KEYS.voiceModel)),
    speakers: pick('speakers', storage.get(SETTINGS_KEYS.speakers)),
    chatAction: pick('chatAction', storage.get(SETTINGS_KEYS.chatAction)),
    consoleAction: pick('consoleAction', storage.get(SETTINGS_KEYS.consoleAction)),
    nextMessage: pick('nextMessage', storage.get(SETTINGS_KEYS.nextMessage)),
    noticeAnswer: pick('noticeAnswer', storage.get(SETTINGS_KEYS.noticeAnswer)),
    noticeCard: pick('noticeCard', storage.get(SETTINGS_KEYS.noticeCard)),
    noticeTurn: pick('noticeTurn', storage.get(SETTINGS_KEYS.noticeTurn)),
    noticePeople: pick('noticePeople', storage.get(SETTINGS_KEYS.noticePeople)),
  };
}

/**
 * Puts the theme on the root element: the class `dark` for both dark themes (what Nuxt UI follows) and `data-theme`
 * (what tells the black one from the dark one in theme.css). No
 * inline style, so a strict CSP without 'unsafe-inline' allows it.
 */
export function applyTheme(theme: Theme, root: HTMLElement | null = typeof document === 'undefined' ? null : document.documentElement): void {
  if (root === null) {
    return;
  }
  root.classList.toggle('dark', theme !== 'light');
  root.dataset.theme = theme;
}

/** The palette a choice means under a theme. */
export const paletteOf = (choice: PaletteChoice, theme: Theme): Palette => (choice === 'theme' ? theme : choice);

/** Names the palette on the root element: console.css follows `data-palette`. */
export function applyPalette(palette: Palette, root: HTMLElement | null = typeof document === 'undefined' ? null : document.documentElement): void {
  if (root !== null) {
    root.dataset.palette = palette;
  }
}

export interface SettingsStore {
  /** the current values; change them through set */
  readonly state: DeepReadonly<Settings>;
  /** changes, remembers and applies one setting; an unknown value is ignored */
  set<K extends keyof Settings>(key: K, value: Settings[K]): void;
}

/**
 * Reads the stored settings, applies language and theme at once and gives a store that remembers changes. A setting
 * changed in another window of the app (the same storage of the device) is taken here at once: the browser tells the
 * other windows of a write with a `storage` event.
 * spec: brief/client-app.md#окна-приложения (main repository) — the settings of the device are the same in every window
 */
export function createSettings(storage: SettingsStorage = defaultStorage(), events: Pick<Window, 'addEventListener'> | null = typeof window === 'undefined' ? null : window): SettingsStore {
  const state = reactive(loadSettings(storage));
  useLang(state.lang);
  applyTheme(state.theme);
  applyPalette(paletteOf(state.palette, state.theme));
  function apply<K extends keyof Settings>(key: K, value: Settings[K]): void {
    state[key] = value;
    if (key === 'lang') {
      useLang(value as Lang);
    } else if (key === 'theme') {
      applyTheme(value as Theme);
    }
    if (key === 'theme' || key === 'palette') {
      applyPalette(paletteOf(state.palette, state.theme));
    }
  }
  const keyOf = new Map((Object.entries(SETTINGS_KEYS) as [keyof Settings, string][]).map(([k, stored]) => [stored, k] as const));
  events?.addEventListener('storage', (e: StorageEvent) => {
    const key = e.key === null ? undefined : keyOf.get(e.key);
    if (key !== undefined && e.newValue !== null && allowed(key, e.newValue) && state[key] !== e.newValue) {
      apply(key, e.newValue);
    }
  });
  return {
    state: readonly(state),
    set(key, value) {
      if (!allowed(key, value)) {
        return;
      }
      storage.set(SETTINGS_KEYS[key], value);
      apply(key, value);
    },
  };
}

/**
 * What the device chose for its live conversations: whether the voices are told apart and the voice of the answers.
 *
 * spec: brief/client-app.md#голос-в-настройках-клиента (main repository)
 */
export function conversationOptions(settings: SettingsStore): { speakers?: boolean; voice?: string } {
  return { ...(settings.state.speakers === 'off' ? { speakers: false } : {}), ...(settings.state.voiceModel === '' ? {} : { voice: settings.state.voiceModel }) };
}

export const SETTINGS: InjectionKey<SettingsStore> = Symbol('mercurius.settings');

/** Gives the store to the shell and the settings menu below; call it in the setup of the root component. */
export function provideSettings(store: SettingsStore): void {
  provide(SETTINGS, store);
}

let fallback: SettingsStore | null = null;

/** The store given by provideSettings; without one, a single store over the default storage. */
export function useSettings(): SettingsStore {
  const given = inject(SETTINGS, null);
  if (given !== null) {
    return given;
  }
  fallback ??= createSettings();
  return fallback;
}
