// A link of another messenger opened the app on a run or on a tab of the browser: the screen opens it in its viewer panel once the agent has
// answered (the link is up before it: who the member is and what the agent offers is not known yet), and tells the carrier it did.
// spec: brief/client-app.md#панель-просмотра (main repository)
import { watch } from 'vue';
import type { Session } from './session.js';
import { contextOfPlace } from './tab-links.js';
import type { StartRun, StartTab, Viewer } from './viewer.js';

export function useStartRun(o: { session: () => Session; viewer: Viewer; start: () => StartRun | StartTab | null; started: () => void }): void {
  watch([() => o.start(), () => (o.session().agent.value.greeted ? o.session().agent.value.member?.id ?? null : null)] as const, ([start, member]) => {
    if (start !== null && member !== null) {
      o.viewer.open('tab' in start ? { kind: 'tab', chat: '', context: contextOfPlace(start.place, member), tab: start.tab } : { kind: 'run', chat: '', run: start.run, focus: start.step });
      o.started();
    }
  }, { immediate: true });
}
