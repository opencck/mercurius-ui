// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { clearDrafts } from '../../src/app/drafts.js';
import { createInputHistory, HISTORY_KEY, historyWalker } from '../../src/app/history.js';
import { memoryStorage } from '../../src/settings/index.js';

describe('the input history of a console', () => {
  it('keeps what was typed per chat, without a repeat of the last, across a restart', () => {
    const storage = memoryStorage();
    const h = createInputHistory(storage);
    h.add('ws:c1', 'ls');
    h.add('ws:c1', 'ls');
    h.add('ws:c1', '  /model  ');
    h.add('ws:c1', '   ');
    h.add('ws:c2', 'other');
    expect(createInputHistory(storage).of('ws:c1')).toEqual(['ls', '/model']);
    expect(createInputHistory(storage).of('ws:c2')).toEqual(['other']);
  });

  it('is bounded and survives a broken store; signing out clears it', () => {
    const storage = memoryStorage();
    const h = createInputHistory(storage);
    for (let i = 0; i < 120; i++) {
      h.add('c', 'e' + String(i));
    }
    for (let i = 0; i < 55; i++) {
      h.add('chat' + String(i), 'x');
    }
    const again = createInputHistory(storage);
    expect(again.of('c')).toEqual([]);
    expect(again.of('chat54')).toEqual(['x']);
    expect(createInputHistory(memoryStorage({ [HISTORY_KEY]: '{"a":1}' })).of('a')).toEqual([]);
    clearDrafts(storage);
    expect(createInputHistory(storage).of('chat54')).toEqual([]);
  });

  it('walks up to older entries and down back to what was being typed', () => {
    const w = historyWalker(() => ['one', 'two']);
    expect(w.step('down', 'draft')).toBeNull();
    expect(w.step('up', 'draft')).toBe('two');
    expect(w.step('up', 'two')).toBe('one');
    expect(w.step('up', 'one')).toBeNull();
    expect(w.step('down', 'one')).toBe('two');
    expect(w.step('down', 'two')).toBe('draft');
    expect(w.step('down', 'draft')).toBeNull();
  });
});
