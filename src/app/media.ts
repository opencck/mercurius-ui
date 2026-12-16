// Whether the window matches a media query, kept up with its size; false where there is no window to ask.
import { onUnmounted, ref, type Ref } from 'vue';

export function useMedia(query: string): Ref<boolean> {
  const list = typeof window === 'undefined' || typeof window.matchMedia !== 'function' ? null : window.matchMedia(query);
  const matches = ref(list?.matches ?? false);
  const follow = (e: MediaQueryListEvent): void => {
    matches.value = e.matches;
  };
  list?.addEventListener('change', follow);
  onUnmounted(() => list?.removeEventListener('change', follow));
  return matches;
}
