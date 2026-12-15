import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { provideMenu } from '../src/app/context-menu.js';
import { CARRIER_EDIT, type CarrierEdit } from '../src/carrier.js';
import ContextMenu from '../src/components/ContextMenu.vue';

afterEach(() => {
  document.body.innerHTML = '';
});

function rightClick(el: Element): MouseEvent {
  const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 40 });
  el.dispatchEvent(e);
  return e;
}

const items = (): string[] => [...document.querySelectorAll('[data-context-item]')].map(b => b.textContent?.trim() ?? '');

describe('the menu of the right button', () => {
  it('draws the menu of the element and cancels the one of the browser on the web page', async () => {
    const view = mount(ContextMenu, { props: { openLink: vi.fn() }, attachTo: document.body });
    const row = document.createElement('div');
    document.body.append(row);
    const run = vi.fn();
    provideMenu(row, () => [[{ label: 'Rename', run }]]);
    const e = rightClick(row);
    await nextTick();
    expect(e.defaultPrevented).toBe(true);
    expect(items()).toEqual(['Rename']);
    document.querySelector<HTMLElement>('[data-context-item]')!.click();
    await nextTick();
    expect(run).toHaveBeenCalled();
    expect(document.querySelector('[data-context-menu]')).toBeNull();
    view.unmount();
  });

  it('leaves the browser its menu where the app has nothing', async () => {
    const view = mount(ContextMenu, { attachTo: document.body });
    const plain = document.createElement('p');
    document.body.append(plain);
    expect(rightClick(plain).defaultPrevented).toBe(false);
    await nextTick();
    expect(document.querySelector('[data-context-menu]')).toBeNull();
    view.unmount();
  });

  it('on the desktop lets the gesture reach the main process and adds the words of the spelling to a field', async () => {
    let spell: ((s: { word: string; suggestions: string[] }) => void) | null = null;
    const editCommand = vi.fn();
    const edit: CarrierEdit = { edit: editCommand, replaceMisspelling: vi.fn(), copyImage: vi.fn(), onSpelling: (fn) => { spell = fn; return () => undefined; } };
    const view = mount(ContextMenu, { attachTo: document.body, global: { provide: { [CARRIER_EDIT as symbol]: edit } } });
    const field = document.createElement('textarea');
    document.body.append(field);
    const e = rightClick(field);
    await nextTick();
    expect(e.defaultPrevented).toBe(false);
    expect(items()).toEqual(['Cut', 'Copy', 'Paste', 'Select all']);
    spell!({ word: 'helo', suggestions: ['hello'] });
    await nextTick();
    expect(items()[0]).toBe('hello');
    [...document.querySelectorAll<HTMLElement>('[data-context-item]')].find(b => b.textContent?.includes('Paste'))!.click();
    expect(editCommand).toHaveBeenCalledWith('paste');
    expect(document.activeElement).toBe(field);
    view.unmount();
  });

  it('closes on Esc and on a press outside', async () => {
    const view = mount(ContextMenu, { attachTo: document.body });
    const row = document.createElement('div');
    document.body.append(row);
    provideMenu(row, () => [[{ label: 'A', run: vi.fn() }]]);
    rightClick(row);
    await nextTick();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await nextTick();
    expect(document.querySelector('[data-context-menu]')).toBeNull();
    rightClick(row);
    await nextTick();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await nextTick();
    expect(document.querySelector('[data-context-menu]')).toBeNull();
    view.unmount();
  });
});
