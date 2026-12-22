import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { nextWord, TURN_WORDS, turnWords } from '../src/app/turn-words.js';
import TurnWord from '../src/components/TurnWord.vue';
import { LANGS, useLang } from '../src/i18n.js';

afterEach(() => {
  vi.useRealTimers();
  useLang('en');
});

// spec: brief/client-app.md#слова-хода (main repository)
describe('the words of a turn', () => {
  it('are a hundred or more in each language, each once', () => {
    for (const lang of LANGS) {
      expect(TURN_WORDS[lang].length, lang).toBeGreaterThanOrEqual(100);
      expect(new Set(TURN_WORDS[lang]).size, lang).toBe(TURN_WORDS[lang].length);
    }
  });

  it('take those of the file with or instead of them', () => {
    expect(turnWords('en', null)).toBe(TURN_WORDS.en);
    expect(turnWords('en', { mode: 'replace', verbs: ['A'] })).toEqual(['A']);
    expect(turnWords('en', { mode: 'append', verbs: ['A'] }).length).toBe(TURN_WORDS.en.length + 1);
    expect(nextWord(['A', 'B'], 'A', () => 0.99)).toBe('B');
    expect(nextWord(['A'], 'A')).toBe('A');
  });

  it('change every few seconds, and stand still for who asked for less motion', async () => {
    vi.useFakeTimers();
    const spinnerVerbs = { mode: 'replace' as const, verbs: ['Flying', 'Landing'] };
    const view = mount(TurnWord, { props: { settings: { spinnerVerbs } } });
    const first = view.get('.m-shimmer').text();
    vi.advanceTimersByTime(9000);
    await nextTick();
    expect(view.get('.m-shimmer').text()).not.toBe(first);
    await view.setProps({ settings: { spinnerVerbs, prefersReducedMotion: true } });
    const still = view.get('.m-shimmer');
    expect(still.attributes('data-still')).toBe('true');
    const word = still.text();
    vi.advanceTimersByTime(30_000);
    await nextTick();
    expect(view.get('.m-shimmer').text()).toBe(word);
    view.unmount();
  });
});
