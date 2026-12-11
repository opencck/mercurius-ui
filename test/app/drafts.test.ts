// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createDrafts, DRAFTS_KEY, MAX_DRAFT } from '../../src/app/drafts.js';
import { memoryStorage } from '../../src/settings/index.js';

describe('drafts of the input', () => {
  it('keeps a draft per chat across a restart and forgets an empty one', () => {
    const storage = memoryStorage();
    const a = createDrafts(storage);
    a.set('ws:c1', 'half a sen');
    a.set('ws:c2', 'x');
    a.set('ws:c2', '');
    const b = createDrafts(storage);
    expect(b.get('ws:c1')).toBe('half a sen');
    expect(b.get('ws:c2')).toBe('');
  });

  it('is bounded in count and length, and survives a broken store', () => {
    const storage = memoryStorage();
    const d = createDrafts(storage);
    for (let i = 0; i < 120; i++) {
      d.set('c' + String(i), 't');
    }
    d.set('long', 'y'.repeat(MAX_DRAFT + 10));
    const again = createDrafts(storage);
    expect(again.get('c0')).toBe('');
    expect(again.get('c119')).toBe('t');
    expect(again.get('long').length).toBe(MAX_DRAFT);
    expect(createDrafts(memoryStorage({ [DRAFTS_KEY]: '{"__proto__":1}' })).get('__proto__')).toBe('');
    expect(createDrafts(memoryStorage({ [DRAFTS_KEY]: 'not json' })).get('a')).toBe('');
  });
});
