import { describe, expect, it } from 'vitest';
import { comboLabel, comboOf, createHotkeys, HOTKEY_ACTIONS, refusal, usable } from '../../src/app/hotkeys.js';
import { memoryStorage } from '../../src/settings/index.js';

// spec: brief/client-app.md#горячие-клавиши (main repository)
// jsdom reads Ctrl with Alt as AltGr; a real keyboard says which it was
function key(code: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { code, cancelable: true, ...init });
  Object.defineProperty(e, 'getModifierState', { value: () => false, configurable: true });
  return e;
}

describe('hotkeys of the device', () => {
  it('matches the keys the app had before anyone changed them', () => {
    const keys = createHotkeys(memoryStorage());

    expect(keys.match(key('KeyK', { ctrlKey: true }))).toBe('palette');
    expect(keys.match(key('KeyK', { metaKey: true })), 'Mod is Ctrl or the command key').toBe('palette');
    expect(keys.match(key('ArrowRight', { ctrlKey: true, altKey: true }))).toBe('pane.next');
    expect(keys.match(key('ArrowDown', { ctrlKey: true, altKey: true })), 'an action may have two keys').toBe('pane.next');
    expect(keys.match(key('ArrowLeft', { ctrlKey: true, altKey: true }))).toBe('pane.prev');
    expect(keys.match(key('Backslash', { ctrlKey: true, altKey: true }))).toBe('pane.splitRight');
    expect(keys.match(key('Minus', { ctrlKey: true, altKey: true }))).toBe('pane.splitBelow');
    expect(keys.match(key('KeyW', { ctrlKey: true, altKey: true }))).toBe('pane.close');
    expect(keys.match(key('Equal', { ctrlKey: true }))).toBe('zoom.in');
    expect(keys.match(key('NumpadSubtract', { ctrlKey: true }))).toBe('zoom.out');
    expect(keys.match(key('Digit0', { ctrlKey: true }))).toBe('zoom.reset');
    expect(keys.match(key('KeyK')), 'a letter alone is typing').toBeNull();
    expect(keys.match(key('KeyK', { ctrlKey: true, shiftKey: true })), 'every modifier counts').toBeNull();
  });

  it('never takes a key typed with AltGr or while composing', () => {
    const keys = createHotkeys(memoryStorage());
    const altGr = key('Backslash', { ctrlKey: true, altKey: true });
    Object.defineProperty(altGr, 'getModifierState', { value: (k: string) => k === 'AltGraph' });
    const composing = key('KeyK', { ctrlKey: true, isComposing: true });

    expect(keys.match(altGr)).toBeNull();
    expect(keys.match(composing)).toBeNull();
    expect(comboOf(altGr)).toBeNull();
  });

  it('keeps a changed key on the device and gives the old one back on a reset', () => {
    const storage = memoryStorage();
    const keys = createHotkeys(storage);

    keys.set('pane.close', 'Ctrl+Shift+KeyQ');

    expect(keys.combos('pane.close')).toEqual(['Ctrl+Shift+KeyQ']);
    expect(keys.changed('pane.close')).toBe(true);
    expect(keys.match(key('KeyW', { ctrlKey: true, altKey: true })), 'the old key is free').toBeNull();
    expect(createHotkeys(storage).match(key('KeyQ', { ctrlKey: true, shiftKey: true })), 'read again from the device').toBe('pane.close');

    keys.reset('pane.close');
    expect(keys.changed('pane.close')).toBe(false);
    expect(createHotkeys(storage).match(key('KeyW', { ctrlKey: true, altKey: true }))).toBe('pane.close');
  });

  it('lets an action have no key', () => {
    const storage = memoryStorage();
    const keys = createHotkeys(storage);

    keys.set('palette', null);

    expect(keys.combos('palette')).toEqual([]);
    expect(keys.match(key('KeyK', { ctrlKey: true }))).toBeNull();
    expect(createHotkeys(storage).combos('palette')).toEqual([]);
    keys.reset();
    expect(keys.match(key('KeyK', { ctrlKey: true }))).toBe('palette');
  });

  it('names who holds a key, and a key given to another is taken from the first', () => {
    const keys = createHotkeys(memoryStorage());

    expect(keys.holder('Ctrl+Alt+KeyW')).toBe('pane.close');
    expect(keys.holder('Ctrl+Alt+KeyW', 'pane.close')).toBeNull();
    expect(keys.holder('Ctrl+KeyK'), 'Ctrl+K is held by the key written as Mod+K').toBe('palette');

    keys.set('pane.splitRight', 'Ctrl+Alt+KeyW');

    expect(keys.combos('pane.close'), 'one key does one thing').toEqual([]);
    expect(keys.match(key('KeyW', { ctrlKey: true, altKey: true }))).toBe('pane.splitRight');
  });

  it('takes from a key press what it can be written as, and refuses what would be typing', () => {
    expect(comboOf(key('KeyQ', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+KeyQ');
    expect(comboOf(key('ControlLeft', { ctrlKey: true })), 'a modifier alone is not a key yet').toBeNull();
    expect(usable('Ctrl+KeyQ')).toBe(true);
    expect(usable('F6')).toBe(true);
    expect(usable('KeyQ'), 'a letter alone').toBe(false);
    expect(usable('Shift+KeyQ'), 'a capital letter').toBe(false);
    expect(usable('Ctrl+Enter what'), 'not a key at all').toBe(false);
  });

  it('leaves to the input the keys text is edited with', () => {
    for (const combo of ['Ctrl+KeyC', 'Mod+KeyV', 'Ctrl+KeyX', 'Ctrl+KeyA', 'Ctrl+KeyZ', 'Ctrl+Shift+KeyZ', 'Meta+KeyY', 'Ctrl+ArrowLeft', 'Ctrl+Shift+ArrowRight', 'Alt+ArrowLeft', 'Ctrl+Home', 'Ctrl+Backspace', 'Alt+Delete', 'Ctrl+PageUp']) {
      expect(refusal(combo), combo).toBe('editing');
      expect(usable(combo), combo).toBe(false);
    }
    expect(refusal('Ctrl+Alt+ArrowLeft'), 'Alt over the main modifier edits nothing').toBeNull();
    expect(refusal('Ctrl+Alt+KeyC')).toBeNull();
    expect(refusal('KeyQ')).toBe('typing');
    expect(refusal('Shift+Digit1')).toBe('typing');
    expect(refusal('nonsense')).toBe('typing');
    const keys = createHotkeys(memoryStorage());
    keys.set('pane.close', 'Ctrl+KeyC');
    expect(keys.combos('pane.close'), 'such a key is not taken').toEqual(['Ctrl+Alt+KeyW']);
  });

  it('never takes a key the input method is still composing', () => {
    expect(comboOf(new KeyboardEvent('keydown', { code: 'KeyK', key: 'Process', ctrlKey: true }))).toBeNull();
  });

  it('drops what the device kept wrongly', () => {
    const storage = memoryStorage({ 'mercurius.hotkeys': JSON.stringify({ palette: ['KeyK'], 'pane.close': 'nonsense', unknown: ['Ctrl+KeyU'], 'zoom.in': ['Ctrl+Shift+KeyI'] }) });
    const keys = createHotkeys(storage);

    expect(keys.combos('palette'), 'a letter alone is not kept').toEqual(['Mod+KeyK']);
    expect(keys.combos('pane.close')).toEqual(['Ctrl+Alt+KeyW']);
    expect(keys.combos('zoom.in')).toEqual(['Ctrl+Shift+KeyI']);
    expect(createHotkeys(memoryStorage({ 'mercurius.hotkeys': '{broken' })).combos('palette')).toEqual(['Mod+KeyK']);
  });

  it('writes a key the way the keyboard shows it', () => {
    expect(comboLabel('Mod+KeyK', false)).toBe('Ctrl+K');
    expect(comboLabel('Mod+KeyK', true)).toBe('⌘K');
    expect(comboLabel('Ctrl+Alt+ArrowRight', false)).toBe('Ctrl+Alt+→');
    expect(comboLabel('Ctrl+Alt+Backslash', false)).toBe('Ctrl+Alt+\\');
    expect(comboLabel('Ctrl+Shift+Digit1', true)).toBe('⌃⇧1');
    expect(comboLabel('F6', false)).toBe('F6');
  });

  it('lets two views have the same key', () => {
    const keys = createHotkeys(memoryStorage());

    expect(keys.match(key('KeyK', { ctrlKey: true }), 'manage')).toBe('manage.search');
    keys.set('manage.search', 'Ctrl+Shift+KeyF');
    expect(keys.match(key('KeyK', { ctrlKey: true })), 'the console keeps its own').toBe('palette');
    expect(keys.holder('Mod+KeyK', 'manage.search'), 'nothing of the management holds it').toBeNull();
  });

  it('has no key held twice in one view', () => {
    const seen = new Set<string>();
    for (const action of HOTKEY_ACTIONS) {
      for (const combo of action.defaults) {
        expect(usable(combo), combo).toBe(true);
        expect(seen.has(action.scope + ' ' + combo), combo).toBe(false);
        seen.add(action.scope + ' ' + combo);
      }
    }
  });
});
