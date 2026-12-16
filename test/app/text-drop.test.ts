import { afterEach, describe, expect, it, vi } from 'vitest';
import { carriesText, insertText, useTextDrop } from '../../src/app/text-drop.js';

const transfer = (types: string[], text = ''): DataTransfer => ({ types, getData: (t: string) => (t === 'text/plain' ? text : ''), dropEffect: 'none' }) as unknown as DataTransfer;
function drag(type: string, dt: DataTransfer): DragEvent {
  const e = new Event(type, { bubbles: true, cancelable: true }) as DragEvent;
  Object.defineProperty(e, 'dataTransfer', { value: dt });
  return e;
}
/** A drag begins on an element of the page, as the browser tells it. */
function begin(html: string): Element {
  document.body.innerHTML = html;
  const from = document.body.querySelector('[data-from]')!;
  from.dispatchEvent(new Event('dragstart', { bubbles: true }));
  return from;
}

afterEach(() => {
  window.dispatchEvent(new Event('dragend'));
  document.body.innerHTML = '';
});

// spec: brief/client-app.md#вид-консоль (main repository) — перетаскивание текста в поле ввода
describe('text put into an input', () => {
  it('goes where the caret is, over the selection, and at the end of an input that never had it', () => {
    expect(insertText('one three', 'two ', { start: 4, end: 4 }, 100)).toEqual({ value: 'one two three', caret: 8 });
    expect(insertText('one XXX three', 'two', { start: 4, end: 7 }, 100)).toEqual({ value: 'one two three', caret: 7 });
    expect(insertText('one', ' two', null, 100)).toEqual({ value: 'one two', caret: 7 });
    expect(insertText('one', 'x', { start: 99, end: 5 }, 100), 'a caret out of the text').toEqual({ value: 'onex', caret: 4 });
  });

  it('is cut to the longest message, by whole characters', () => {
    expect(insertText('12345', 'abcdef', null, 8)).toEqual({ value: '12345abc', caret: 8 });
    expect(insertText('12345678', 'a', null, 8).value).toBe('12345678');
    expect(insertText('1', '😀😀', null, 4).value, 'not half an emoji').toBe('1😀');
  });
});

describe('a drag of text over a zone', () => {
  it('is told from files and from a pane or a tab that is dragged', () => {
    useTextDrop({ enabled: () => true, input: () => null, onText: () => undefined });
    expect(carriesText(transfer(['text/plain']))).toBe(true);
    expect(carriesText(transfer(['Files', 'text/plain']))).toBe(false);
    expect(carriesText(transfer(['text/html']))).toBe(false);
    begin('<div draggable="true"><span data-from>tab</span></div>');
    expect(carriesText(transfer(['text/plain'])), 'dockview drags a tab with an empty text').toBe(false);
    window.dispatchEvent(new Event('dragend'));
    begin('<p data-from>selected words</p>');
    expect(carriesText(transfer(['text/plain']))).toBe(true);
  });

  it('gives the text on drop, as a copy, and leaves a drag inside the own input to the browser', () => {
    document.body.innerHTML = '<textarea data-own></textarea>';
    const onText = vi.fn();
    let enabled = true;
    const zone = useTextDrop({ enabled: () => enabled, input: () => document.body.querySelector('[data-own]'), onText });
    const dt = transfer(['text/plain'], 'hello\nworld');
    const over = drag('dragover', dt);
    expect(zone.on.dragover(over)).toBe(true);
    expect(over.defaultPrevented).toBe(true);
    expect(dt.dropEffect).toBe('copy');
    expect(zone.on.drop(drag('drop', dt))).toBe(true);
    expect(onText).toHaveBeenCalledWith('hello\nworld');

    enabled = false;
    expect(zone.on.dragover(drag('dragover', dt)), 'a chat one cannot write to').toBe(false);
    enabled = true;
    document.body.querySelector('[data-own]')!.dispatchEvent(new Event('dragstart', { bubbles: true }));
    const inside = drag('drop', dt);
    expect(zone.on.drop(inside)).toBe(false);
    expect(inside.defaultPrevented).toBe(false);
    expect(onText).toHaveBeenCalledTimes(1);
  });
});
