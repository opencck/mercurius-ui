// What the carrier needs to know about the screen to behave like a native app: whether there is a step back (the
// back button of the Telegram Mini App, the system back on a phone) and whether closing now would lose what the
// person typed (a confirm before closing). Views register while they are on screen; the carrier asks.
// spec: brief/client-app.md#носители-и-возможности (main repository)
import { computed, getCurrentInstance, onUnmounted, shallowReactive } from 'vue';

type Back = { active: () => boolean; run: () => void };

const backs = shallowReactive<Back[]>([]);
const unsaved = shallowReactive<(() => boolean)[]>([]);

function registered<T>(list: T[], item: T): void {
  list.push(item);
  if (getCurrentInstance() !== null) {
    onUnmounted(() => {
      const at = list.indexOf(item);
      if (at !== -1) {
        list.splice(at, 1);
      }
    });
  }
}

/**
 * A step back of a view while `active` says so: a chat open on top of the list, a panel slid over. The one
 * registered last among the active ones goes first, so a panel over a chat closes before the chat does.
 */
export function useBack(active: () => boolean, run: () => void): void {
  registered(backs, { active, run });
}

/** There is a step back now. */
export const canGoBack = computed(() => backs.some(b => b.active()));

/** Takes the step back; false — there was none. */
export function goBack(): boolean {
  const step = backs.findLast(b => b.active());
  step?.run();
  return step !== undefined;
}

/** What the person typed would be lost on closing while `active` says so (a text the device does not keep, an upload). */
export function useUnsaved(active: () => boolean): void {
  registered(unsaved, active);
}

/** The same for a text that outlives the views: it is asked about as long as the window is. */
export function holdUnsaved(active: () => boolean): void {
  unsaved.push(active);
}

/** Closing now would lose what was typed. */
export const hasUnsaved = computed(() => unsaved.some(u => u()));
