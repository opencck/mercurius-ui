// The source of a player of a chat: an address of the agent it reads by parts — it starts at once, seeks anywhere and
// holds no file whole, whatever the size — or, from an older server, a blob: address of the whole file.
// spec: brief/client-app.md#видео-в-чате (main repository)
import { computed, ref, watch, type ComputedRef } from 'vue';
import type { FileRef } from '../protocol/index.js';
import { MAX_VIDEO, type Images } from './images.js';

/** an address ends with its ticket and a pause outlives a connection: it is asked for again this many times in a row */
const RENEWALS = 3;

export interface Player {
  readonly url: ComputedRef<string | null>;
  /** it was asked for and does not play here */
  readonly failed: ComputedRef<boolean>;
  /** the file is whole too big and the server gives no parts of it */
  readonly tooBig: ComputedRef<boolean>;
  readonly asked: ComputedRef<boolean>;
  start(): void;
  /** The element failed: a broken address is asked for again and goes on from the same place. */
  error(e: Event): void;
  /** The element knows the length: the place it was at before a new address. */
  ready(e: Event): void;
}

export function usePlayer(o: { chat: () => string; file: () => FileRef; images: () => Images; autostart?: () => boolean }): Player {
  const asked = ref(false);
  const broken = ref(false);
  const tooBig = ref(false);
  /** undefined — being asked for, null — no parts: the whole file */
  const address = ref<string | null | undefined>(undefined);
  let renewals = 0;
  let at = 0;
  let turn = 0;

  async function ask(): Promise<void> {
    const mine = ++turn;
    const { file, size } = o.file();
    if (file === null) {
      return;
    }
    const got = await o.images().stream(o.chat(), file);
    if (mine === turn) {
      address.value = got;
      tooBig.value = got === null && size > MAX_VIDEO;
    }
  }
  function start(): void {
    if (!asked.value) {
      asked.value = true;
      void ask();
    }
  }
  watch(() => [o.chat(), o.file().file] as const, () => {
    turn++;
    asked.value = broken.value = tooBig.value = false;
    address.value = undefined;
    renewals = at = 0;
    if (o.autostart?.() === true) {
      start();
    }
  }, { immediate: true });

  const whole = computed(() => {
    void o.images().version.value;
    const id = o.file().file;
    return asked.value && address.value === null && !tooBig.value && !broken.value && id !== null ? o.images().url(o.chat(), id) : null;
  });
  return {
    asked: computed(() => asked.value),
    tooBig: computed(() => tooBig.value),
    url: computed(() => (broken.value ? null : address.value ?? whole.value)),
    failed: computed(() => {
      void o.images().version.value;
      const id = o.file().file;
      return broken.value || tooBig.value || (asked.value && address.value === null && id !== null && o.images().failed(o.chat(), id));
    }),
    start,
    error(e) {
      const el = e.target as HTMLMediaElement;
      // it played: the address or the connection ended, not the kind of the file
      if (typeof address.value === 'string' && el.currentTime > 0 && renewals < RENEWALS) {
        renewals++;
        at = el.currentTime;
        void ask();
        return;
      }
      broken.value = true;
    },
    ready(e) {
      if (at > 0) {
        (e.target as HTMLMediaElement).currentTime = at;
        at = 0;
      }
      renewals = 0;
    },
  };
}
