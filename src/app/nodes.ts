// The open nodes of the list of chats of the member (sidebar nodes): read from the server when the link is up and again
// when another device changed them, written a second after the last change. A server that keeps none (no `sidebar` in
// the features) — they are kept on this device instead.
// spec: brief/client-app.md#вид-чат (main repository) — дерево проектов, раскрытые узлы на сервере
import { ref, watch, type Ref } from 'vue';
import { defaultStorage, type SettingsStorage } from '../settings/index.js';
import type { Session } from './session.js';
import type { NodeKey, Nodes } from './sidebar.js';

/** the key on the device when the server keeps no nodes */
export const NODES_KEY = 'mercurius.sidebar.nodes';
/** a change is written this long after the last one */
const SAVE_AFTER = 1000;
const MAX_NODES = 500;

export interface SidebarNodeStore {
  readonly nodes: Ref<Nodes>;
  set(key: NodeKey, open: boolean): void;
  stop(): void;
}

function readDevice(storage: SettingsStorage): Record<string, boolean> {
  try {
    const v: unknown = JSON.parse(storage.get(NODES_KEY) ?? '{}');
    if (typeof v !== 'object' || v === null || Array.isArray(v)) {
      return {};
    }
    return Object.fromEntries(Object.entries(v).filter((e): e is [string, boolean] => typeof e[1] === 'boolean').slice(0, MAX_NODES));
  } catch {
    return {};
  }
}

export function useSidebarNodes(session: Session, storage: SettingsStorage = defaultStorage()): SidebarNodeStore {
  const nodes = ref<Nodes>({});
  const onServer = (): boolean => session.has('sidebar');
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** a change of this device not yet written: a read from the server does not take it back */
  let dirty = false;

  async function load(): Promise<void> {
    if (!onServer()) {
      nodes.value = readDevice(storage);
      return;
    }
    const got = await session.sidebarNodes();
    if (got !== null && !dirty) {
      nodes.value = got.nodes;
    }
  }

  function write(): void {
    timer = null;
    const next = { ...nodes.value };
    if (onServer()) {
      void session.putSidebarNodes(next).then(() => {
        dirty = false;
      });
    } else {
      storage.set(NODES_KEY, JSON.stringify(next));
      dirty = false;
    }
  }

  const stops = [
    // read when the link is up (and the features are known); again after a reconnect
    watch(() => session.agent.value.connection === 'online', (online) => {
      if (online) {
        void load();
      }
    }, { immediate: true }),
    // another device of the member changed them
    watch(() => session.agent.value.sidebar.stale, (stale) => {
      if (stale) {
        void load();
      }
    }),
  ];

  return {
    nodes,
    set(key, open) {
      if (nodes.value[key] === open) {
        return;
      }
      nodes.value = { ...nodes.value, [key]: open };
      dirty = true;
      if (timer !== null) {
        clearTimeout(timer);
      }
      timer = setTimeout(write, SAVE_AFTER);
    },
    stop() {
      stops.forEach(s => s());
      if (timer !== null) {
        clearTimeout(timer);
        write();
      }
    },
  };
}
