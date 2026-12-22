import { afterEach, describe, expect, it } from 'vitest';
import { applyTheme, createSettings, defaultStorage, loadSettings, memoryStorage, SETTINGS_KEYS } from '../src/settings/index.js';
import { currentLang, t, useLang } from '../src/i18n.js';

afterEach(() => {
  useLang('en');
  document.documentElement.className = '';
  document.documentElement.removeAttribute('data-theme');
});

describe('settings', () => {
  it('defaults to English, the dark theme and the chat view — not the language of the browser', () => {
    expect(loadSettings(memoryStorage())).toEqual({ lang: 'en', theme: 'dark', palette: 'theme', view: 'chat', voiceInput: 'off', dictationModel: '', voiceModel: '', speakers: 'on', chatAction: 'voice', consoleAction: 'talk', nextMessage: 'on', noticeAnswer: 'on', noticeCard: 'on', noticeTurn: 'on', noticePeople: 'off' });
  });

  it('ignores stored values it does not know', () => {
    const storage = memoryStorage({ [SETTINGS_KEYS.lang]: 'de', [SETTINGS_KEYS.theme]: '<x>', [SETTINGS_KEYS.view]: 'console' });

    expect(loadSettings(storage)).toEqual({ lang: 'en', theme: 'dark', palette: 'theme', view: 'console', voiceInput: 'off', dictationModel: '', voiceModel: '', speakers: 'on', chatAction: 'voice', consoleAction: 'talk', nextMessage: 'on', noticeAnswer: 'on', noticeCard: 'on', noticeTurn: 'on', noticePeople: 'off' });
  });

  it('remembers a choice and applies the stored ones at start, before sign-in', () => {
    const storage = memoryStorage();
    const first = createSettings(storage);
    first.set('lang', 'ru');
    first.set('theme', 'light');
    first.set('view', 'console');

    // a reload: a new store over the same storage
    useLang('en');
    applyTheme('dark');
    const second = createSettings(storage);

    expect(second.state).toEqual({ lang: 'ru', theme: 'light', palette: 'theme', view: 'console', voiceInput: 'off', dictationModel: '', voiceModel: '', speakers: 'on', chatAction: 'voice', consoleAction: 'talk', nextMessage: 'on', noticeAnswer: 'on', noticeCard: 'on', noticeTurn: 'on', noticePeople: 'off' });
    expect(currentLang()).toBe('ru');
    expect(t('signOut')).toBe('Выйти');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('names the palette of the console on the root: by the theme until one is chosen', () => {
    const store = createSettings(memoryStorage());
    const palette = () => document.documentElement.dataset.palette;
    expect(palette(), 'the palette of the same name').toBe('dark');
    store.set('theme', 'black');
    expect(palette()).toBe('black');
    expect(document.documentElement.classList.contains('dark'), 'black is a dark theme').toBe(true);
    expect(document.documentElement.dataset.theme).toBe('black');
    store.set('theme', 'light');
    expect(palette()).toBe('light');
    store.set('palette', 'dark');
    expect(palette()).toBe('dark');
    store.set('theme', 'dark');
    expect(palette(), 'a chosen one does not go by the theme').toBe('dark');
    store.set('palette', 'theme');
    expect(palette()).toBe('dark');
  });

  it('switches the theme by a class and an attribute of the root, never an inline style', () => {
    applyTheme('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.getAttribute('style')).toBeNull();

    applyTheme('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('works where localStorage throws or is missing', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { throw new Error('SecurityError'); } });
    try {
      const storage = defaultStorage();
      storage.set('a', 'b');
      expect(storage.get('a')).toBe('b');
    } finally {
      if (original !== undefined) {
        Object.defineProperty(globalThis, 'localStorage', original);
      }
    }
  });

  it('keeps settings in localStorage by default', () => {
    localStorage.removeItem(SETTINGS_KEYS.theme);
    createSettings().set('theme', 'light');

    expect(localStorage.getItem(SETTINGS_KEYS.theme)).toBe('light');
    localStorage.removeItem(SETTINGS_KEYS.theme);
  });
  it('keeps a model of dictation by its reference and nothing else there', () => {
    const storage = memoryStorage({ 'mercurius.dictationModel': 'bad model <script>' });
    expect(loadSettings(storage).dictationModel).toBe('');
    const store = createSettings(storage);
    store.set('dictationModel', 'parakeet:unified-asr-0.6b');
    expect(storage.get('mercurius.dictationModel')).toBe('parakeet:unified-asr-0.6b');
    store.set('dictationModel', 'x y');
    expect(store.state.dictationModel).toBe('parakeet:unified-asr-0.6b');
    store.set('dictationModel', '');
    expect(store.state.dictationModel).toBe('');
  });
});
