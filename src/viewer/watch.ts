// Reads a run again and again while it goes on, for the panel that watches it: the steps of a run of another messenger
// come to the app by no events, they are asked for by its number.
// spec: brief/client-app.md#панель-просмотра (main repository)
import type { RunSteps } from '../protocol/index.js';

/** between an answer and the next question: well under what the agent lets a device ask a minute */
export const WATCH_MS = 2000;

export type RunWatch = {
  read: () => Promise<RunSteps | null>;
  /** there is a link to ask over; without one the watch only waits */
  online: () => boolean;
  show: (run: RunSteps | null) => void;
};

/** Starts at once; ends by itself with the run. What was read stays when a later reading fails. Returns the way to stop. */
export function watchRun(o: RunWatch): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  let known = false;
  async function ask(): Promise<void> {
    timer = null;
    if (!known || o.online()) {
      const got = await o.read();
      if (stopped) {
        return;
      }
      if (got !== null || !known) {
        o.show(got);
      }
      known ||= got !== null;
      if (!known || got?.going === false) {
        return;
      }
    }
    timer = setTimeout(() => void ask(), WATCH_MS);
  }
  void ask();
  return () => {
    stopped = true;
    if (timer !== null) {
      clearTimeout(timer);
    }
  };
}
