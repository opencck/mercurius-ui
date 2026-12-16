// The colours of a piece of code for a component: what is known at once, the rest when the piece is on screen and its
// text is whole. Until then, and when there are none to give, the component draws plain text of the same shape.
import { onBeforeUnmount, onMounted, shallowRef, watch, type Ref, type ShallowRef } from 'vue';
import type { Language } from './languages.js';
import { cachedTokens, tokensOf, type Token } from './shiki.js';

export function useTokens(el: Ref<Element | null>, source: () => { code: string; language: Language | ''; waiting: boolean }): ShallowRef<Token[][] | null> {
  const tokens = shallowRef<Token[][] | null>(null);
  let seen = false;
  let alive = true;
  let observer: IntersectionObserver | null = null;

  async function ask(): Promise<void> {
    const { code, language, waiting } = source();
    tokens.value = cachedTokens(code, language) ?? null;
    if (tokens.value !== null || waiting || !seen || language === '') {
      return;
    }
    const got = await tokensOf(code, language);
    const now = source();
    if (alive && now.code === code && now.language === language) {
      tokens.value = got;
    }
  }

  watch(() => {
    const s = source();
    return s.language + (s.waiting ? '1' : '0') + s.code;
  }, () => void ask(), { immediate: true });
  onMounted(() => {
    const show = (): void => {
      seen = true;
      observer?.disconnect();
      observer = null;
      void ask();
    };
    if (typeof IntersectionObserver === 'undefined' || el.value === null) {
      show();
      return;
    }
    observer = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) {
        show();
      }
    }, { rootMargin: '300px' });
    observer.observe(el.value);
  });
  onBeforeUnmount(() => {
    alive = false;
    observer?.disconnect();
  });
  return tokens;
}
