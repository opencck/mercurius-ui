import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { CARRIER_EDIT, type CarrierEdit } from '../../src/carrier.js';
import ContextMenu from '../../src/components/ContextMenu.vue';
import CodeView from '../../src/files/CodeView.vue';

const clipboard = { writeText: vi.fn((_text: string) => Promise.resolve()), readText: vi.fn(() => Promise.resolve('new')) };
beforeEach(() => {
  clipboard.writeText.mockClear();
  clipboard.readText.mockReset().mockResolvedValue('new');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
});
afterEach(() => {
  document.getSelection()?.removeAllRanges();
  document.body.innerHTML = '';
});

type Handle = { selectAll(): void; selectedText(): string };

function open(props: Record<string, unknown> = {}, edit: CarrierEdit | null = null) {
  const global = { provide: { [CARRIER_EDIT as symbol]: edit } };
  const menu = mount(ContextMenu, { attachTo: document.body, global });
  const code = mount(CodeView, { props: { lines: ['one', 'two'], path: 'a.txt', editable: true, ...props }, attachTo: document.body, global });
  return { code, editor: code.vm as unknown as Handle, close: () => { code.unmount(); menu.unmount(); } };
}
async function rightClick(el: Element): Promise<MouseEvent> {
  const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  el.dispatchEvent(e);
  await nextTick();
  return e;
}
const buttons = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>('[data-context-item]')];
const items = (): string[] => buttons().map(b => (b.textContent ?? '').trim() + (b.disabled ? ' (off)' : ''));
async function press(label: string): Promise<void> {
  buttons().find(b => b.textContent?.trim() === label)!.click();
  await flushPromises();
}

describe('the menu of a text', () => {
  it('copies, cuts and pastes on the web page', async () => {
    const { code, editor, close } = open();
    const row = code.get('.me-text').element;
    expect((await rightClick(row)).defaultPrevented).toBe(true);
    expect(items()).toEqual(['Cut (off)', 'Copy (off)', 'Paste', 'Select all', 'Find']);
    await press('Select all');
    expect(editor.selectedText()).toBe('one\ntwo');
    await rightClick(row);
    await press('Copy');
    expect(clipboard.writeText).toHaveBeenLastCalledWith('one\ntwo');
    expect(code.emitted('change')).toBeUndefined();
    expect(document.activeElement).toBe(code.get('textarea').element);
    await rightClick(row);
    await press('Cut');
    expect(code.emitted('change')!.at(-1)).toEqual([['']]);
    await rightClick(row);
    await press('Paste');
    expect(code.emitted('change')!.at(-1)).toEqual([['new']]);
    close();
  });

  it('only copies where the text may not be changed', async () => {
    const { code, close } = open({ editable: false });
    await rightClick(code.get('.me-text').element);
    expect(items()).toEqual(['Copy (off)', 'Select all', 'Find']);
    close();
  });

  it('is the same from the key of the menu, which lands on the hidden field', async () => {
    const { code, close } = open();
    await rightClick(code.get('textarea').element);
    expect(items()).toContain('Paste');
    close();
  });

  it('says when the browser does not give the clipboard', async () => {
    clipboard.readText.mockRejectedValue(new Error('denied'));
    const { code, close } = open();
    await rightClick(code.get('.me-text').element);
    await press('Paste');
    expect(code.emitted('change')).toBeUndefined();
    expect(code.emitted('refused')).toHaveLength(1);
    expect(document.activeElement, 'the keys paste at once').toBe(code.get('textarea').element);
    close();
  });

  it('on the desktop pastes by the main process, into the field of the editor', async () => {
    let into: Element | null = null;
    const command = vi.fn(() => { into = document.activeElement; });
    const edit: CarrierEdit = { edit: command, replaceMisspelling: vi.fn(), copyImage: vi.fn(), onSpelling: () => () => undefined };
    const { code, close } = open({}, edit);
    expect((await rightClick(code.get('.me-text').element)).defaultPrevented).toBe(false);
    await press('Paste');
    expect(command).toHaveBeenCalledWith('paste');
    expect(into).toBe(code.get('textarea').element);
    expect(clipboard.readText).not.toHaveBeenCalled();
    close();
  });

  it('leaves a finger the selection of the browser', async () => {
    const { code, close } = open();
    const row = code.get('.me-text').element;
    row.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
    expect((await rightClick(row)).defaultPrevented).toBe(false);
    expect(items()).toEqual([]);
    close();
  });

  it('gives the focus back on Esc', async () => {
    const { code, close } = open();
    const field = code.get('textarea').element;
    field.focus();
    await rightClick(code.get('.me-text').element);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await nextTick();
    expect(document.activeElement).toBe(field);
    close();
  });
});
