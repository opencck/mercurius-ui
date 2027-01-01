import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it } from 'vitest';
import { createHotkeys } from '../../src/app/hotkeys.js';
import { useLang } from '../../src/i18n.js';
import HotkeysSection from '../../src/manage/HotkeysSection.vue';
import { memoryStorage } from '../../src/settings/index.js';

const global = { plugins: [ui] };

afterEach(() => {
  document.body.innerHTML = '';
});

// jsdom reads Ctrl with Alt as AltGr; a real keyboard says which it was
function press(code: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...init });
  Object.defineProperty(e, 'getModifierState', { value: () => false });
  window.dispatchEvent(e);
  return e;
}

function section(storage = memoryStorage()) {
  useLang('en');
  const keys = createHotkeys(storage);
  const view = mount(HotkeysSection, { props: { keys, platform: 'other' }, global, attachTo: document.body });
  return { keys, view };
}

// spec: brief/client-app.md#горячие-клавиши (main repository)
describe('the section of the hotkeys', () => {
  it('shows every action with its keys, and the keys that are not changed apart', () => {
    const { view } = section();

    expect(view.get('[data-hotkey="palette"]').text()).toContain('Ctrl');
    expect(view.get('[data-hotkey="palette"] [data-hotkey-combo]').text().replace(/\s+/g, '')).toBe('CtrlK');
    expect(view.findAll('[data-hotkey="pane.next"] [data-hotkey-combo]'), 'two keys of one action').toHaveLength(2);
    expect(view.find('[data-hotkey="manage.search"]').exists()).toBe(true);
    expect(view.get('[data-hotkeys-fixed]').text()).toContain('Enter');
    expect(view.find('[data-hotkeys-fixed] [data-hotkey-change]').exists(), 'no change there').toBe(false);
    view.unmount();
  });

  it('takes the next key press as the new key of an action, and no other handler sees it', async () => {
    const { keys, view } = section();
    let seen = 0;
    const other = (): void => void seen++;
    window.addEventListener('keydown', other);

    await view.get('[data-hotkey="pane.close"] [data-hotkey-change]').trigger('click');
    expect(view.find('[data-hotkey="pane.close"] [data-hotkey-recording]').exists()).toBe(true);
    press('ControlLeft', { ctrlKey: true });
    expect(view.find('[data-hotkey-recording]').exists(), 'a modifier alone is not a key yet').toBe(true);
    const e = press('KeyQ', { ctrlKey: true, shiftKey: true });
    await flushPromises();

    expect(e.defaultPrevented).toBe(true);
    expect(seen, 'the key is not an action while it is recorded').toBe(0);
    expect(keys.combos('pane.close')).toEqual(['Ctrl+Shift+KeyQ']);
    expect(view.find('[data-hotkey-recording]').exists()).toBe(false);
    expect(view.get('[data-hotkey="pane.close"] [data-hotkey-combo]').text().replace(/\s+/g, '')).toBe('CtrlShiftQ');
    window.removeEventListener('keydown', other);
    view.unmount();
  });

  it('leaves the key as it was on Escape, and says when a key would be typing', async () => {
    const { keys, view } = section();

    await view.get('[data-hotkey="palette"] [data-hotkey-change]').trigger('click');
    press('KeyQ');
    await flushPromises();
    expect(view.get('[data-hotkey-unusable]').attributes('data-hotkey-unusable')).toBe('typing');
    expect(view.find('[data-hotkey-recording]').exists(), 'still waits for a key').toBe(true);
    press('KeyC', { ctrlKey: true });
    await flushPromises();
    expect(view.get('[data-hotkey-unusable]').attributes('data-hotkey-unusable'), 'Ctrl+C copies').toBe('editing');
    press('Escape');
    await flushPromises();

    expect(view.find('[data-hotkey-recording]').exists()).toBe(false);
    expect(keys.combos('palette')).toEqual(['Mod+KeyK']);
    view.unmount();
  });

  it('asks before a key is taken from another action', async () => {
    const { keys, view } = section();

    await view.get('[data-hotkey="pane.splitRight"] [data-hotkey-change]').trigger('click');
    press('KeyW', { ctrlKey: true, altKey: true });
    await flushPromises();

    expect(view.get('[data-hotkey-taken]').text()).toContain('Close the pane');
    expect(keys.combos('pane.splitRight'), 'nothing changed yet').toEqual(['Ctrl+Alt+Backslash']);
    await view.get('[data-hotkey-replace]').trigger('click');

    expect(keys.combos('pane.splitRight')).toEqual(['Ctrl+Alt+KeyW']);
    expect(keys.combos('pane.close')).toEqual([]);
    expect(view.find('[data-hotkey="pane.close"] [data-hotkey-none]').exists()).toBe(true);
    view.unmount();
  });

  it('takes a key away, and gives back the keys of the start: of one action and of all', async () => {
    const { keys, view } = section();

    expect(view.find('[data-hotkey="palette"] [data-hotkey-reset]').exists(), 'nothing to give back yet').toBe(false);
    expect(view.get('[data-hotkeys-reset]').attributes('disabled')).toBeDefined();
    await view.get('[data-hotkey="palette"] [data-hotkey-clear]').trigger('click');
    expect(keys.combos('palette')).toEqual([]);
    keys.set('zoom.in', 'Ctrl+Shift+KeyI');
    await flushPromises();

    await view.get('[data-hotkey="palette"] [data-hotkey-reset]').trigger('click');
    expect(keys.combos('palette')).toEqual(['Mod+KeyK']);
    expect(keys.changed('zoom.in')).toBe(true);
    await view.get('[data-hotkeys-reset]').trigger('click');
    expect(keys.changed()).toBe(false);
    view.unmount();
  });

  it('finds an action by its name or its key', async () => {
    const { view } = section();

    await view.get('input[data-hotkeys-filter], [data-hotkeys-filter] input').setValue('close');
    expect(view.findAll('[data-hotkey]').map(r => r.attributes('data-hotkey'))).toEqual(['pane.close']);
    await view.get('input[data-hotkeys-filter], [data-hotkeys-filter] input').setValue('ctrl+k');
    expect(view.findAll('[data-hotkey]').map(r => r.attributes('data-hotkey'))).toEqual(['palette', 'manage.search']);
    await view.get('input[data-hotkeys-filter], [data-hotkeys-filter] input').setValue('zzz');
    expect(view.find('[data-hotkeys-none]').exists()).toBe(true);
    view.unmount();
  });
});
