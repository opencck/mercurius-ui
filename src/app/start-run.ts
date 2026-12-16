// A link of another messenger opened the app on a run: the screen opens it in its viewer panel once the agent is on line
// (what it may show is the agent's to say), and tells the carrier it did.
// spec: brief/client-app.md#панель-просмотра (main repository)
import { watch } from 'vue';
import type { Session } from './session.js';
import type { StartRun, Viewer } from './viewer.js';

export function useStartRun(o: { session: () => Session; viewer: Viewer; start: () => StartRun | null; started: () => void }): void {
  watch(() => [o.start(), o.session().agent.value.connection === 'online'] as const, ([start, online]) => {
    if (start !== null && online) {
      o.viewer.open({ kind: 'run', chat: '', run: start.run, focus: start.step });
      o.started();
    }
  }, { immediate: true });
}
