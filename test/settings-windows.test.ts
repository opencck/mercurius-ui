// spec: brief/client-app.md#окна-приложения (main repository) — the settings of the device are the same in every window
import { describe, expect, it } from 'vitest';
import { createSettings, memoryStorage, SETTINGS_KEYS } from '../src/settings/index.js';

describe('the settings in several windows', () => {
  it('takes a setting another window wrote, and leaves what is not a setting or not allowed', () => {
    const target = new EventTarget();
    const events = { addEventListener: target.addEventListener.bind(target) } as unknown as Pick<Window, 'addEventListener'>;
    const settings = createSettings(memoryStorage(), events);
    const tell = (key: string, newValue: string | null): void => {
      target.dispatchEvent(Object.assign(new Event('storage'), { key, newValue }));
    };
    tell(SETTINGS_KEYS.consoleAction, 'camera');
    tell(SETTINGS_KEYS.speakers, 'off');
    tell(SETTINGS_KEYS.theme, 'pink');
    tell('mercurius.place', '{}');
    expect(settings.state.consoleAction).toBe('camera');
    expect(settings.state.speakers).toBe('off');
    expect(settings.state.theme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    tell(SETTINGS_KEYS.theme, 'light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
