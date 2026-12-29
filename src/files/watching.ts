// Folders of machines on the screen: the client of the machine is asked to tell when something changes there, for a
// while at a time, as long as somebody looks at them. What the panels and tabs of the window look at goes together:
// the server keeps one list for a device. In the sandbox a change is told without asking.
// spec: brief/client-app.md#правка-файлов (main repository)
import { onBeforeUnmount, watch } from 'vue';
import type { Session } from '../app/session.js';

const SOON = 500;
/** the server lets a list live for 90 s */
const AGAIN = 60_000;
const MAX_FOLDERS = 64;

type Watching = { wants: Map<symbol, readonly string[]>; asked: string; timer: ReturnType<typeof setTimeout> | null };
const kept = new WeakMap<object, Map<string, Watching>>();

function ask(session: Session, source: string, at: Watching, again: boolean): void {
  const seen = typeof document === 'undefined' || document.visibilityState !== 'hidden';
  const paths = seen ? [...new Set([...at.wants.values()].flat())].slice(0, MAX_FOLDERS) : [];
  const key = paths.join('\n') + '\0' + String(paths.length);
  if (session.agent.value.connection === 'online' && (again || key !== at.asked) && (paths.length > 0 || at.asked !== '')) {
    at.asked = paths.length === 0 ? '' : key;
    void session.explorerWatch(source, paths);
  }
  plan(session, source, at, AGAIN);
}
function plan(session: Session, source: string, at: Watching, after: number): void {
  clearTimeout(at.timer ?? undefined);
  at.timer = at.wants.size === 0 && at.asked === '' ? null : setTimeout(() => ask(session, source, at, after === AGAIN), after);
}

/** For the setup of a component: the folders it shows of a source; null — of none. */
export function useWatched(session: Session, wanted: () => { source: string; paths: readonly string[] } | null): void {
  const me = Symbol('watched');
  let mine: string | null = null;
  const put = (source: string, paths: readonly string[] | null): void => {
    let of = kept.get(session);
    if (of === undefined) {
      kept.set(session, of = new Map<string, Watching>());
    }
    let at = of.get(source);
    if (at === undefined) {
      of.set(source, at = { wants: new Map(), asked: '', timer: null });
    }
    if (paths === null) {
      at.wants.delete(me);
    } else {
      at.wants.set(me, paths);
    }
    plan(session, source, at, SOON);
  };
  const take = (): void => {
    const want = wanted();
    const source = want !== null && want.source.startsWith('machine:') && session.has('explorer.edit') ? want.source : null;
    if (mine !== null && mine !== source) {
      put(mine, null);
    }
    mine = source;
    if (source !== null) {
      put(source, want!.paths);
    }
  };
  watch([() => JSON.stringify(wanted()), () => session.has('explorer.edit')], take, { immediate: true });
  // after a break the machine may have forgotten it
  watch(() => session.agent.value.connection === 'online', (online) => {
    const at = mine === null ? undefined : kept.get(session)?.get(mine);
    if (online && at !== undefined) {
      at.asked = '';
      plan(session, mine!, at, SOON);
    }
  });
  document.addEventListener('visibilitychange', take);
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', take);
    if (mine !== null) {
      put(mine, null);
    }
  });
}
