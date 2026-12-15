import { afterEach, describe, expect, it, vi } from 'vitest';
import { activateInput, mayType, onWindowKey, onWindowPaste, typedChar } from '../../src/app/type-focus.js';

afterEach(() => {
  document.body.innerHTML = '';
});

const key = (k: string, over: KeyboardEventInit = {}, target: Element = document.body): KeyboardEvent => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...over });
  Object.defineProperty(e, 'target', { value: target });
  return e;
};

const input = () => ({ insert: vi.fn(), focus: vi.fn() });

describe('typing without clicking the input', () => {
  it('takes a printable key, not a chord, not IME, not a named key', () => {
    expect(typedChar(key('a'))).toBe('a');
    expect(typedChar(key('Я'))).toBe('Я');
    expect(typedChar(key('a', { ctrlKey: true }))).toBeNull();
    expect(typedChar(key('a', { altKey: true }))).toBeNull();
    expect(typedChar(key('a', { metaKey: true }))).toBeNull();
    expect(typedChar(key('a', { isComposing: true }))).toBeNull();
    expect(typedChar(key('Enter'))).toBeNull();
    expect(typedChar(key('ArrowUp'))).toBeNull();
  });

  it('leaves a field, a button with space and an open dialog or menu alone', () => {
    document.body.innerHTML = '<input id="f"><button id="b">x</button>';
    expect(mayType(key('a', {}, document.querySelector('#f')!))).toBe(false);
    expect(mayType(key(' ', {}, document.querySelector('#b')!))).toBe(false);
    expect(mayType(key('a', {}, document.querySelector('#b')!))).toBe(true);
    document.body.insertAdjacentHTML('beforeend', '<div role="dialog"></div>');
    expect(mayType(key('a'))).toBe(false);
  });

  it('types into the active input and gives it the focus', () => {
    const a = input();
    const b = input();
    const releaseA = activateInput(a);
    activateInput(b);
    const e = key('x');
    onWindowKey(e);
    expect(b.insert).toHaveBeenCalledWith('x');
    expect(b.focus).toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(true);
    expect(a.insert).not.toHaveBeenCalled();
    releaseA();
    onWindowKey(key('y'));
    expect(b.insert).toHaveBeenLastCalledWith('y');
  });

  it('does nothing when no input is active, and forgets one that left', () => {
    const a = input();
    const release = activateInput(a);
    release();
    const e = key('x');
    onWindowKey(e);
    expect(e.defaultPrevented).toBe(false);
    expect(a.insert).not.toHaveBeenCalled();
  });

  it('pastes text into the active input when the focus is elsewhere', () => {
    const a = input();
    const release = activateInput(a);
    const e = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(e, 'clipboardData', { value: { getData: (t: string) => (t === 'text' || t === 'text/plain' ? 'hello' : '') } });
    Object.defineProperty(e, 'target', { value: document.body });
    onWindowPaste(e);
    expect(a.insert).toHaveBeenCalledWith('hello');
    expect(e.defaultPrevented).toBe(true);
    release();
  });
});
