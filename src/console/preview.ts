// The picture shown while the pointer rests on its line. One loads at a time: a pointer drawn over a feed of a hundred
// pictures asks for the one it stopped at, not for a hundred tickets. A sound and a video are never loaded by a hover.
// spec: brief/client-app.md#вложения-в-консоли (main repository)
import { onBeforeUnmount, ref, watch, type Ref } from 'vue';
import type { Images } from '../app/images.js';

/** the pointer rests this long before anything shows */
export const HOVER_AFTER = 300;

/** what is being loaded for a hover; null — nothing */
let loading: { images: Images; chat: string; file: string } | null = null;

const busy = (): boolean => loading !== null && loading.images.url(loading.chat, loading.file) === null && !loading.images.failed(loading.chat, loading.file);

export function usePreview(o: { images: () => Images | undefined; chat: () => string; file: () => string | null; picture: () => boolean }): {
  at: Ref<{ x: number; y: number } | null>; url: Ref<string | null>; enter(this: void, e: PointerEvent): void; leave(this: void): void;
} {
  const at = ref<{ x: number; y: number } | null>(null);
  const url = ref<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | null = null;

  function load(): void {
    const images = o.images();
    const file = o.file();
    if (images === undefined || file === null || !o.picture() || at.value === null) {
      return;
    }
    if (busy() && (loading!.file !== file || loading!.chat !== o.chat())) {
      return; // the next change of the pictures asks again
    }
    loading = { images, chat: o.chat(), file };
    url.value = images.url(o.chat(), file);
  }
  watch(() => o.images()?.version.value, load);

  const leave = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    at.value = null;
  };
  onBeforeUnmount(leave);
  return {
    at, url, leave,
    enter(e) {
      // a finger has no hover: the first touch pins
      if (e.pointerType === 'touch') {
        return;
      }
      leave();
      const point = { x: e.clientX, y: e.clientY };
      timer = setTimeout(() => {
        timer = null;
        at.value = point;
        load();
      }, HOVER_AFTER);
    },
  };
}
