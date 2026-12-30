// A link of another messenger opened the app on a run: the screen opens it in its viewer panel once the agent has
// answered (the link is up before it: who the member is and what the agent offers is not known yet), and tells the carrier it did.
// spec: brief/client-app.md#панель-просмотра (main repository)
import { watch } from 'vue';
import type { Session } from './session.js';
import type { StartRun, Viewer } from './viewer.js';

export function useStartRun(o: { session: () => Session; viewer: Viewer; start: () => StartRun | null; started: () => void }): void {
  watch([() => o.start(), () => o.session().agent.value.greeted] as const, ([start, greeted]) => {
    if (start !== null && greeted) {
      o.viewer.open({ kind: 'run', chat: '', run: start.run, focus: start.step });
      o.started();
    }
  }, { immediate: true });
}
