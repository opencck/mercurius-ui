// The line under an answer in another messenger leads to the steps of the run by an address of that messenger (or of the
// web app). The same message read here opens the steps in the panel of the screen: the address would take the person
// out of the app and back into it. The agent says how the addresses of its runs begin (`runLinks` of `app.hello`); a
// link to a run of another agent is a link like any other. The links to the tabs of its browser go the same way.
// spec: brief/client-app.md#панель-просмотра (main repository)
import { computed, inject, provide } from 'vue';
import { RENDER_CONTEXT } from '../render/vnodes.js';
import type { Session } from './session.js';
import { contextOfPlace, tabOfLink } from './tab-links.js';
import type { StartRun, Viewer } from './viewer.js';

/** The run (and the step) an address names; null — it is not one of these beginnings, or no number follows it. */
export function runOfLink(url: string, beginnings: readonly string[]): StartRun | null {
  const start = beginnings.find(b => b !== '' && url.startsWith(b));
  const m = start === undefined ? null : /^([1-9]\d{0,14})(?:(?:_|&step=)([1-9]\d{0,8}))?$/.exec(url.slice(start.length));
  return m === null ? null : { run: Number(m[1]), step: m[2] === undefined ? null : Number(m[2]) };
}

/** For a screen with a viewer: the links to runs of its agent, in any text under it, open in that viewer. */
export function useRunLinks(o: { session: () => Session; viewer: Viewer }): void {
  // the list changes with a greeting only: a text is not drawn again for every event of the agent
  const beginnings = computed(() => o.session().agent.value.runLinks);
  const tabs = computed(() => o.session().agent.value.tabLinks);
  const member = computed(() => o.session().agent.value.member?.id ?? null);
  provide(RENDER_CONTEXT, {
    ...inject(RENDER_CONTEXT, {}),
    ownLink: (url) => {
      const tab = member.value === null ? null : tabOfLink(url, tabs.value);
      if (tab !== null) {
        const context = contextOfPlace(tab.place, member.value!);
        return () => o.viewer.open({ kind: 'tab', chat: '', context, tab: tab.tab });
      }
      const to = runOfLink(url, beginnings.value);
      return to === null ? null : () => o.viewer.open({ kind: 'run', chat: '', run: to.run, focus: to.step });
    },
  });
}
