// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { NO_SELECTION, select, type Selection } from '../../src/app/selection.js';

const order = ['a', 'b', 'c', 'd', 'e'];
const plain = { ctrl: false, meta: false, shift: false };
const ctrl = { ...plain, ctrl: true };
const shift = { ...plain, shift: true };

describe('selecting chats in the list', () => {
  it('adds and removes one with Ctrl (Cmd on macOS)', () => {
    let s: Selection = NO_SELECTION;
    s = select(s, order, 'b', ctrl);
    s = select(s, order, 'd', { ...plain, meta: true });
    expect(s.ids).toEqual(['b', 'd']);
    s = select(s, order, 'b', ctrl);
    expect(s.ids).toEqual(['d']);
    expect(s.anchor).toBe('b');
  });

  it('takes a range from the anchor with Shift, in the order on screen', () => {
    let s = select(NO_SELECTION, order, 'd', ctrl);
    s = select(s, order, 'b', shift);
    expect(s.ids).toEqual(['b', 'c', 'd']);
    expect(s.anchor).toBe('d');
    s = select(s, order, 'e', shift);
    expect(s.ids).toEqual(['d', 'e']);
  });

  it('takes one row with Shift when there is no anchor yet', () => {
    expect(select(NO_SELECTION, order, 'c', shift).ids).toEqual(['c']);
  });

  it('adds a range to the selection with Ctrl+Shift', () => {
    let s = select(NO_SELECTION, order, 'a', ctrl);
    s = select(s, order, 'c', ctrl);
    s = select(s, order, 'e', { ...plain, ctrl: true, shift: true });
    expect(s.ids).toEqual(['a', 'c', 'd', 'e']);
  });

  it('drops the selection on a plain click', () => {
    const s = select(select(NO_SELECTION, order, 'a', ctrl), order, 'c', plain);
    expect(s).toEqual(NO_SELECTION);
  });

  it('forgets an anchor that left the list', () => {
    const s = select(select(NO_SELECTION, order, 'z', ctrl), order, 'b', shift);
    expect(s.ids).toEqual(['b']);
  });
});
