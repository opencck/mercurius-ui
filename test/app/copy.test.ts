import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyText } from '../../src/app/copy.js';
import MessageText from '../../src/components/MessageText.js';

const clipboard = (writeText: (text: string) => Promise<void>): void => {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
};
const noClipboard = (): void => {
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
};

afterEach(() => {
  noClipboard();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

// spec: brief/client-app.md#вид-чат (main repository) — копирование
describe('copying a text', () => {
  it('writes through the clipboard of the page', async () => {
    const write = vi.fn(() => Promise.resolve());
    clipboard(write);
    expect(await copyText('abc')).toBe(true);
    expect(write).toHaveBeenCalledWith('abc');
  });

  it('falls back to the copy command of the document when the clipboard refuses or is not there', async () => {
    let copied = '';
    const command = vi.fn(() => {
      copied = (document.activeElement as HTMLTextAreaElement).value;
      return true;
    });
    document.execCommand = command;
    clipboard(() => Promise.reject(new Error('NotAllowedError')));
    const field = document.createElement('input');
    document.body.append(field);
    field.focus();
    expect(await copyText('line 1\nline 2')).toBe(true);
    expect(copied).toBe('line 1\nline 2');
    expect(command).toHaveBeenCalledWith('copy');
    expect(document.querySelector('textarea'), 'the helper field is gone').toBeNull();
    expect(document.activeElement, 'the focus is back').toBe(field);

    noClipboard();
    expect(await copyText('x')).toBe(true);
  });

  it('tells when nothing could copy', async () => {
    document.execCommand = vi.fn(() => false);
    noClipboard();
    expect(await copyText('x')).toBe(false);
  });
});

// spec: brief/client-app.md#рендер-ответа-и-быстродействие (main repository)
describe('a block of code in an answer', () => {
  it('carries a button that copies its text and says so', async () => {
    const write = vi.fn(() => Promise.resolve());
    clipboard(write);
    const view = mount(MessageText, { props: { text: 'Run it:\n\n```sh\nconnect --pair 123\n```\n\nand `inline` stays plain' } });
    expect(view.findAll('[data-code-copy]')).toHaveLength(1);
    const button = view.get('.m-md-code-box [data-code-copy]');
    expect(button.attributes('aria-label')).toBe('Copy');
    expect(view.get('.m-md-code-box pre.m-md-code').text()).toBe('connect --pair 123');
    await button.trigger('click');
    await flushPromises();
    expect(write).toHaveBeenCalledWith('connect --pair 123');
    expect(view.get('[data-code-copy]').attributes('aria-label')).toBe('Copied');
  });
});
